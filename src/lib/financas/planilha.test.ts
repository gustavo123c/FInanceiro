import { describe, expect, it } from "vitest";
import { adivinharColunas, detectarColunas } from "./planilha-colunas";
import { lerCSV, lerData, lerValor, type Celula } from "./planilha-celulas";
import { lerPlanilha, sentidoProvavel } from "./planilha";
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
    expect(lerValor("-24,50")).toBe(-2450);
    expect(lerValor("R$ 1.823,00")).toBe(182300);
    expect(lerValor("(50,00)")).toBe(-5000);
    expect(lerValor("80,00 D")).toBe(-8000);
    expect(lerValor("1,234.56")).toBe(123456);
    expect(lerValor(-17.3)).toBe(-1730);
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
    for (const d of ["31/02/2026", "31/11", "2026-02-30", "20260431"]) expect(lerData(d, HOJE)).toBeNull();
  });
});

describe("planilhas de banco", () => {
  it("extrato de conta Nubank (CSV): negativo = saída", () => {
    const csv = `Data,Valor,Identificador,Descrição
04/12/2026,800.00,a1,Transferência recebida pelo Pix - TRABALHO LTDA
04/12/2026,-24.50,a2,Compra no débito - Uber
05/12/2026,65.00,a3,Transferência recebida pelo Pix - CAIO
06/12/2026,-80.00,a4,Compra no débito - Posto Shell`;
    const itens = ler(lerCSV(csv));
    expect(itens.map((i) => [i.tipo, i.valorCentavos, i.data])).toEqual([
      ["entrada", 80000, "2026-12-04"],
      ["saida", 2450, "2026-12-04"],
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
      ["05/12", "Caio", 65, ""],
      [],
      ["Saídas"],
      ["Data", "Descrição", "Valor", "Categoria"],
      ["04/12", "Fatura cartão", 88.75, "Cartão"],
      ["05/12", "Bar", 50, "Bar"],
      ["05/12", "Uber", "17,30", "uber"],
      ["06/12", "Gasolina", "", "Combustível"],
    ];
    const itens = ler(linhas);
    expect(itens.map((i) => [i.descricao, i.tipo, i.categoria])).toEqual([
      ["Salário", "entrada", null],
      ["Caio", "entrada", null],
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
      ["investimento", "Tesouro", "100,50", ""],
      ["entrada", "Renata", "320", "07/12/2026"],
    ];
    const itens = ler(linhas);
    expect(itens[0]).toMatchObject({ tipo: "investimento", valorCentavos: 10050, data: null });
    expect(itens[0].avisos).toContain("data_nao_encontrada");
    expect(itens[1]).toMatchObject({ tipo: "entrada", valorCentavos: 32000 });
  });

  it("forma de pagamento e observação vêm juntas; o que não se reconhece fica em branco", () => {
    const itens = ler([
      ["Data", "Descrição", "Valor", "Forma de pagamento", "Obs."],
      ["01/12/2026", "Mercado", "50,00", "Cartão de Débito", "festa"],
      ["02/12/2026", "Farmácia", "20,00", "PIX", ""],
      ["03/12/2026", "Curso", "90,00", "Cheque", null],
      ["04/12/2026", "Tênis", "300,00", "Crédito 3x", "3 vezes"],
    ]);
    expect(itens.map((i) => [i.formaPagamento, i.observacao])).toEqual([
      ["debito", "festa"],
      ["pix", null],
      [null, null],
      ["credito", "3 vezes"],
    ]);
  });
  it("sem cabeçalho: adivinha as colunas", () => {
    const linhas: Celula[][] = [
      ["04/12/2026", "Uber", "24,50"],
      ["05/12/2026", "Bar", "50,00"],
      ["06/12/2026", "Spotify", "21,90"],
    ];
    const itens = ler(linhas);
    expect(itens.map((i) => [i.descricao, i.valorCentavos])).toEqual([
      ["Uber", 2450],
      ["Bar", 5000],
      ["Spotify", 2190],
    ]);
  });

  it("marca linhas repetidas na própria planilha", () => {
    const linhas: Celula[][] = [
      ["Data", "Descrição", "Valor"],
      ["04/12/2026", "Uber", "24,50"],
      ["04/12/2026", "uber", "24,50"],
    ];
    const itens = ler(linhas);
    expect(itens[0].avisos).not.toContain("duplicata_no_arquivo");
    expect(itens[1].avisos).toContain("duplicata_no_arquivo");
  });

  it("a planilha de dezembro inteira chega aos totais esperados", () => {
    const linhas: Celula[][] = [
      ["Data", "Descrição", "Valor", "Tipo", "Categoria", "Pessoa"],
      ["04/12/2026", "Salário", "1.500,00", "entrada", "", ""],
      ["05/12/2026", "Caio", "55,00", "entrada", "", "Caio"],
      ["07/12/2026", "Igor", "28,00", "entrada", "", "Igor"],
      ["07/12/2026", "Renata", "240,00", "entrada", "", "Renata"],
      ["04/12/2026", "Fatura cartão de crédito", "88,75", "saída", "Cartão de crédito", ""],
      ["04/12/2026", "Uber", "24,50", "saída", "Transporte", ""],
      ["05/12/2026", "Bar", "45,00", "saída", "Lazer", ""],
      ["05/12/2026", "Uber", "17,30", "saída", "Transporte", ""],
      ["06/12/2026", "Gasolina", "95,00", "saída", "Combustível", ""],
      ["06/12/2026", "Nina", "70,00", "saída", "", "Nina"],
      ["06/12/2026", "Nina", "42,30", "saída", "", "Nina"],
      ["06/12/2026", "Uber", "31,20", "saída", "Transporte", ""],
      ["06/12/2026", "Spotify", "21,90", "saída", "Assinaturas", ""],
      ["06/12/2026", "Nina", "35,00", "saída", "", "Nina"],
      ["06/12/2026", "Comida", "48,60", "saída", "Alimentação", ""],
      ["06/12/2026", "Uber", "22,40", "saída", "Transporte", ""],
      ["07/12/2026", "Comida", "12,40", "saída", "Alimentação", ""],
      ["07/12/2026", "Uber", "9,60", "saída", "Transporte", ""],
      ["07/12/2026", "Uber", "13,80", "saída", "Transporte", ""],
      ["", "Investimento", "100,50", "investimento", "", ""],
    ];
    const itens = ler(linhas);
    const movs = itens.map((it, i) => ({ id: String(i), ...it, valorCentavos: it.valorCentavos! }));
    const r = calcularResumo(movs, "so_fatura");
    expect(formatarBRL(r.entradas)).toBe("R$ 1.823,00");
    expect(formatarBRL(r.saidas)).toBe("R$ 577,75");
    expect(formatarBRL(r.investido)).toBe("R$ 100,50");
    expect(formatarBRL(r.saldo)).toBe("R$ 1.144,75");
    expect(r.porCategoria[0]).toEqual({ categoria: "Transferência para pessoas", total: 14730 });
  });
});
