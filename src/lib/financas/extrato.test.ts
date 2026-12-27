import { describe, expect, it } from "vitest";
import { baseDoItem, detectarColunasExtrato, lerExtratoCSV, mapaCompleto, normalizarTransacao } from "./extrato";
import { lerExtratos } from "./ofx";
import { lerCSV } from "./planilha-celulas";

const hoje = "2026-12-20";
const ler = (texto: string, extra: { inverter?: boolean } = {}) => {
  const linhas = lerCSV(texto);
  return lerExtratoCSV(linhas, { ...detectarColunasExtrato(linhas), hoje, ...extra });
};

describe("normalização", () => {
  it("aceita o que é válido e diz o motivo do que não é, sem repetir o conteúdo", () => {
    expect(normalizarTransacao({ data: "2026-12-01", valorCentavos: -100, descricao: "  Café   da  esquina " })).toEqual({
      data: "2026-12-01",
      valorCentavos: -100,
      descricao: "Café da esquina",
    });
    expect(normalizarTransacao({ data: "2026-02-31", valorCentavos: 1, descricao: "segredo" })).toBe("Data inválida ou ausente");
    expect(normalizarTransacao({ data: "2026-02-28", valorCentavos: null, descricao: "segredo" })).toBe("Valor inválido ou ausente");
    expect(normalizarTransacao({ data: "2026-02-28", valorCentavos: 10.5, descricao: "" })).toBe("Valor inválido ou ausente");
    expect(normalizarTransacao({ data: "2026-02-28", valorCentavos: 0, descricao: "" })).toBe("Valor zerado");
  });
  it("OFX e CSV da mesma transação chegam à mesma base", () => {
    const [o] = lerExtratos("<OFX><STMTRS><STMTTRN><DTPOSTED>20261204<TRNAMT>-22.40<MEMO>Tarifa  PIX</STMTTRN></STMTRS></OFX>");
    const c = ler("Data;Histórico;Valor\n04/12/2026;TARIFA PIX;-22,40")!;
    expect(baseDoItem(o.itens[0])).toBe(baseDoItem(c.itens[0]));
  });
});

describe("extrato em CSV", () => {
  it("acha o cabeçalho depois de linhas de texto, lê valor com sinal, saldo do último dia e período", () => {
    const e = ler(
      'Banco Exemplo;;;\nPeríodo: dezembro;;;\nData;Histórico;Valor (R$);Saldo\n01/12/2026;SALDO ANTERIOR;;1.000,00\n02/12/2026;"PIX; JOÃO";-1.234,56;-234,56\n03/12/2026;TED;500,00;265,44\nTotal;;-734,56;',
    )!;
    expect(e.itens).toEqual([
      { data: "2026-12-02", valorCentavos: -123456, descricao: "PIX; JOÃO" },
      { data: "2026-12-03", valorCentavos: 50000, descricao: "TED" },
    ]);
    expect(e).toMatchObject({ inicio: "2026-12-02", fim: "2026-12-03", saldo: { centavos: 26544, data: "2026-12-03" }, erros: [] });
  });
  it("colunas separadas de crédito e débito; do mais novo para o mais velho usa o saldo da primeira linha", () => {
    const e = ler("Data,Descrição,Crédito,Débito,Saldo\n05/12/2026,B,,10.00,90.00\n05/12/2026,A,100.00,,100.00\n01/12/2026,Z,,5.00,0.00")!;
    expect(e.itens.map((i) => i.valorCentavos)).toEqual([-1000, 10000, -500]);
    expect(e.saldo).toEqual({ centavos: 9000, data: "2026-12-05" });
  });
  it("arquivo de um dia só: a ordem sai da conta do saldo", () => {
    const novoPrimeiro = ler("Data,Descrição,Valor,Saldo\n05/12/2026,B,-10.00,90.00\n05/12/2026,A,100.00,100.00")!;
    const velhoPrimeiro = ler("Data,Descrição,Valor,Saldo\n05/12/2026,A,100.00,100.00\n05/12/2026,B,-10.00,90.00")!;
    expect(novoPrimeiro.saldo?.centavos).toBe(9000);
    expect(velhoPrimeiro.saldo?.centavos).toBe(9000);
  });
  it("relata os erros com o número da linha e segue com o resto", () => {
    const e = ler("Data;Descrição;Valor\n31/02/2026;A;-1,00\n03/12/2026;B;abc\n04/12/2026;C;-2,00\n\n05/12/2026;D;0,00")!;
    expect(e.itens).toHaveLength(1);
    expect(e.erros).toEqual([
      { linha: 2, motivo: "Data inválida ou ausente" },
      { linha: 3, motivo: "Valor inválido ou ausente" },
      { linha: 6, motivo: "Valor zerado" },
    ]);
  });
  it("troca o sinal quando a pessoa pede e exige data e valor no mapa", () => {
    expect(ler("Data;Descrição;Valor\n04/12/2026;C;2,00", { inverter: true })!.itens[0].valorCentavos).toBe(-200);
    const linhas = lerCSV("a;b;c\n04/12/2026;C;2,00");
    const d = detectarColunasExtrato(linhas);
    expect(d).toEqual({ linhaCabecalho: -1, mapa: {} });
    expect(mapaCompleto(d.mapa)).toBe(false);
    expect(lerExtratoCSV(linhas, { ...d, hoje })).toBeNull();
    expect(lerExtratoCSV(linhas, { linhaCabecalho: 0, mapa: { data: 0, descricao: 1, valor: 2 }, hoje })!.itens).toHaveLength(1);
  });
});

describe("erros no OFX", () => {
  it("lê letras escritas como código e não quebra com um código que não existe", () => {
    const [o] = lerExtratos("<OFX><STMTRS><STMTTRN><DTPOSTED>20261204<TRNAMT>-1.00<MEMO>A&#231;a&#xED; &#99999999;</STMTTRN></STMTRS></OFX>");
    expect(o.itens[0].descricao).toBe("Açaí &#99999999;");
  });
  it("aponta a linha do arquivo em que o lançamento começa", () => {
    const [e] = lerExtratos(
      "OFXHEADER:100\n\n<OFX>\n<STMTRS>\n<STMTTRN>\n<DTPOSTED>20261204\n<TRNAMT>-1.00\n</STMTTRN>\n<STMTTRN>\n<DTPOSTED>20261399\n<TRNAMT>-1.00\n</STMTTRN>\n</STMTRS>\n</OFX>",
    );
    expect(e.itens).toHaveLength(1);
    expect(e.erros).toEqual([{ linha: 9, motivo: "Data inválida ou ausente (2º lançamento)" }]);
  });
});
