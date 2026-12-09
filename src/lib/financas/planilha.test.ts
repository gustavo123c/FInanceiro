import { describe, expect, it } from "vitest";
import { adivinharColunas, detectarColunas, lerCSV, lerData, lerPlanilha, lerValor, sentidoProvavel, type Celula } from "./planilha";
import { CATEGORIAS_PADRAO } from "./categorias";
import { calcularResumo } from "./calculos";
import { formatarBRL } from "./dinheiro";

const HOJE = "2026-12-08";
const CATS = CATEGORIAS_PADRAO.map((c) => c.nome);

function ler(linhas: Celula[][]) {
  const det = detectarColunas(linhas);
  const linhaCabecalho = det?.linhaCabecalho ?? -1;
  const mapa = det?.mapa ?? adivinharColunas(linhas, HOJE);
  return lerPlanilha(linhas, { hoje: HOJE, mapa, linhaCabecalho, sentidoPositivo: sentidoProvavel(linhas, mapa, linhaCabecalho), categorias: CATS });
}

describe("valores e datas", () => {
  it("lê valores com sinal", () => {
    expect(lerValor("-20,93")).toBe(-2093);
    expect(lerValor("R$ 1.204,00")).toBe(120400);
    expect(lerValor("(50,00)")).toBe(-5000);
    expect(lerValor("80,00 D")).toBe(-8000);
    expect(lerValor("1,234.56")).toBe(123456);
    expect(lerValor(-14.96)).toBe(-1496);
    expect(lerValor("abc")).toBeNull();
  });
  it("lê datas", () => {
    expect(lerData("04/12/2026", HOJE)).toBe("2026-12-04");
    expect(lerData("04/12/26", HOJE)).toBe("2026-12-04");
    expect(lerData("2026-12-04", HOJE)).toBe("2026-12-04");
    expect(lerData("04/12", HOJE)).toBe("2026-12-04");
    expect(lerData(46360, HOJE)).toBe("2026-12-04"); // série do Excel
    expect(lerData(new Date(Date.UTC(2026, 11, 4)), HOJE)).toBe("2026-12-04");
    expect(lerData("Uber", HOJE)).toBeNull();
  });
});

describe("planilhas de banco", () => {
  it("extrato de conta Nubank (CSV): negativo = saída", () => {
    const csv = `Data,Valor,Identificador,Descrição
04/12/2026,800.00,a1,Transferência recebida pelo Pix - TRABALHO LTDA
04/12/2026,-20.93,a2,Compra no débito - Uber
05/12/2026,65.00,a3,Transferência recebida pelo Pix - ZECA
06/12/2026,-80.00,a4,Compra no débito - Posto Shell`;
    const itens = ler(lerCSV(csv));
    expect(itens.map((i) => [i.tipo, i.valorCentavos, i.data])).toEqual([
      ["entrada", 80000, "2026-12-04"],
      ["saida", 2093, "2026-12-04"],
      ["entrada", 6500, "2026-12-05"],
      ["saida", 8000, "2026-12-06"],
    ]);
    expect(itens[1].categoria).toBe("Transporte");
    expect(itens[3].categoria).toBe("Combustível");
  });

  it("fatura Nubank (CSV): tudo positivo = gastos", () => {
    const csv = `date,title,amount
2026-12-04,Uber *Trip,20.93
2026-12-06,Spotify,12.90`;
    const itens = ler(lerCSV(csv));
    expect(itens.every((i) => i.tipo === "saida")).toBe(true);
    expect(itens.map((i) => i.categoria)).toEqual(["Transporte", "Assinaturas"]);
  });

  it("colunas separadas de entrada e saída, com ; e linha de total", () => {
    const csv = `Data;Histórico;Crédito;Débito
04/12/2026;SALARIO;800,00;
05/12/2026;BAR DO ZE;;50,00
;Saldo do dia;;
;TOTAL;800,00;50,00`;
    const itens = ler(lerCSV(csv));
    expect(itens.map((i) => [i.descricao, i.tipo, i.valorCentavos])).toEqual([
      ["SALARIO", "entrada", 80000],
      ["BAR DO ZE", "saida", 5000],
    ]);
  });
});

describe("planilha feita à mão", () => {
  it("seções Entradas/Saídas e categorias com nomes diferentes são padronizadas", () => {
    const linhas: Celula[][] = [
      ["Entradas"],
      ["Data", "Descrição", "Valor", "Categoria"],
      ["04/12", "Salário", 800, ""],
      ["05/12", "Zeca", 65, ""],
      [],
      ["Saídas"],
      ["Data", "Descrição", "Valor", "Categoria"],
      ["04/12", "Fatura cartão", 62.02, "Cartão"],
      ["05/12", "Bar", 50, "Bar"],
      ["05/12", "Uber", "14,96", "uber"],
      ["06/12", "Gasolina", "", "Combustível"],
    ];
    const itens = ler(linhas);
    expect(itens.map((i) => [i.descricao, i.tipo, i.categoria])).toEqual([
      ["Salário", "entrada", null],
      ["Zeca", "entrada", null],
      ["Fatura cartão", "saida", "Cartão de crédito"],
      ["Bar", "saida", "Lazer"],
      ["Uber", "saida", "Transporte"],
      ["Gasolina", "saida", "Combustível"],
    ]);
    expect(itens[2].ehPagamentoFatura).toBe(true);
    expect(itens[5].avisos).toContain("valor_ilegivel");
  });

  it("coluna de tipo e linha sem data", () => {
    const linhas: Celula[][] = [
      ["Tipo", "O que", "Valor", "Data"],
      ["investimento", "Tesouro", "63,90", ""],
      ["entrada", "Claudia", "320", "07/12/2026"],
    ];
    const itens = ler(linhas);
    expect(itens[0]).toMatchObject({ tipo: "investimento", valorCentavos: 6390, data: null });
    expect(itens[0].avisos).toContain("data_nao_encontrada");
    expect(itens[1]).toMatchObject({ tipo: "entrada", valorCentavos: 32000 });
  });

  it("sem cabeçalho: adivinha as colunas", () => {
    const linhas: Celula[][] = [
      ["04/12/2026", "Uber", "20,93"],
      ["05/12/2026", "Bar", "50,00"],
      ["06/12/2026", "Spotify", "12,90"],
    ];
    const itens = ler(linhas);
    expect(itens.map((i) => [i.descricao, i.valorCentavos])).toEqual([
      ["Uber", 2093],
      ["Bar", 5000],
      ["Spotify", 1290],
    ]);
  });

  it("marca linhas repetidas na própria planilha", () => {
    const linhas: Celula[][] = [
      ["Data", "Descrição", "Valor"],
      ["04/12/2026", "Uber", "20,93"],
      ["04/12/2026", "uber", "20,93"],
    ];
    const itens = ler(linhas);
    expect(itens[0].avisos).not.toContain("duplicata_no_arquivo");
    expect(itens[1].avisos).toContain("duplicata_no_arquivo");
  });

  it("a planilha de dezembro inteira chega aos totais esperados", () => {
    const linhas: Celula[][] = [
      ["Data", "Descrição", "Valor", "Tipo", "Categoria", "Pessoa"],
      ["04/12/2026", "Salário", "800,00", "entrada", "", ""],
      ["05/12/2026", "Zeca", "65,00", "entrada", "", "Zeca"],
      ["07/12/2026", "Heitor", "19,00", "entrada", "", "Heitor"],
      ["07/12/2026", "Claudia", "320,00", "entrada", "", "Claudia"],
      ["04/12/2026", "Fatura cartão de crédito", "62,02", "saída", "Cartão de crédito", ""],
      ["04/12/2026", "Uber", "20,93", "saída", "Transporte", ""],
      ["05/12/2026", "Bar", "50,00", "saída", "Lazer", ""],
      ["05/12/2026", "Uber", "14,96", "saída", "Transporte", ""],
      ["06/12/2026", "Gasolina", "80,00", "saída", "Combustível", ""],
      ["06/12/2026", "Malu", "80,00", "saída", "", "Malu"],
      ["06/12/2026", "Malu", "58,70", "saída", "", "Malu"],
      ["06/12/2026", "Uber", "35,38", "saída", "Transporte", ""],
      ["06/12/2026", "Spotify", "12,90", "saída", "Assinaturas", ""],
      ["06/12/2026", "Malu", "50,00", "saída", "", "Malu"],
      ["06/12/2026", "Comida", "56,00", "saída", "Alimentação", ""],
      ["06/12/2026", "Uber", "18,90", "saída", "Transporte", ""],
      ["07/12/2026", "Comida", "6,50", "saída", "Alimentação", ""],
      ["07/12/2026", "Uber", "3,87", "saída", "Transporte", ""],
      ["07/12/2026", "Uber", "10,70", "saída", "Transporte", ""],
      ["", "Investimento", "63,90", "investimento", "", ""],
    ];
    const itens = ler(linhas);
    const movs = itens.map((it, i) => ({ id: String(i), ...it, valorCentavos: it.valorCentavos! }));
    const r = calcularResumo(movs, "so_fatura");
    expect(formatarBRL(r.entradas)).toBe("R$ 1.204,00");
    expect(formatarBRL(r.saidas)).toBe("R$ 560,86");
    expect(formatarBRL(r.investido)).toBe("R$ 63,90");
    expect(formatarBRL(r.saldo)).toBe("R$ 579,24");
    expect(r.porCategoria[0]).toEqual({ categoria: "Transferência para pessoas", total: 18870 });
  });
});
