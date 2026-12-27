import { describe, expect, it } from "vitest";
import { interpretarTexto } from "./texto-livre";

const HOJE = "2026-12-08"; // terça-feira
const ler = (t: string) => interpretarTexto(t, HOJE)!;

describe("texto livre", () => {
  it("uber 24,50 → saída, Transporte, hoje", () => {
    expect(ler("uber 24,50")).toMatchObject({
      tipo: "saida",
      valorCentavos: 2450,
      data: HOJE,
      descricao: "Uber",
      categoria: "Transporte",
      pessoa: null,
    });
  });

  it("recebi 65 do caio ontem → entrada, Caio, ontem", () => {
    expect(ler("recebi 65 do caio ontem")).toMatchObject({
      tipo: "entrada",
      valorCentavos: 6500,
      data: "2026-12-07",
      pessoa: "Caio",
      descricao: "Caio",
    });
  });

  it("investi 100,50 → investimento", () => {
    expect(ler("investi 100,50")).toMatchObject({ tipo: "investimento", valorCentavos: 10050, descricao: "Investimento" });
  });

  it("gasolina 80 sábado → Combustível, último sábado", () => {
    expect(ler("gasolina 80 sábado")).toMatchObject({
      tipo: "saida",
      valorCentavos: 8000,
      data: "2026-12-05",
      descricao: "Gasolina",
      categoria: "Combustível",
    });
  });

  it("mandei 42,30 pra Nina → transferência para pessoa", () => {
    expect(ler("mandei 42,30 pra Nina")).toMatchObject({
      tipo: "saida",
      valorCentavos: 4230,
      pessoa: "Nina",
      categoria: "Transferência para pessoas",
    });
  });

  it("pagamento de fatura", () => {
    expect(ler("paguei fatura do cartão 88,75")).toMatchObject({
      tipo: "saida",
      valorCentavos: 8875,
      categoria: "Cartão de crédito",
      ehPagamentoFatura: true,
    });
  });

  it("salário 800 → entrada", () => {
    expect(ler("salário 800")).toMatchObject({ tipo: "entrada", valorCentavos: 80000, descricao: "Salário" });
  });

  it("data dd/mm, forma de pagamento e R$", () => {
    expect(ler("spotify R$ 21,90 no crédito 06/12")).toMatchObject({
      valorCentavos: 2190,
      data: "2026-12-06",
      categoria: "Assinaturas",
      formaPagamento: "credito",
      descricao: "Spotify",
    });
  });

  it("dd/mm no futuro: longe é o do ano anterior; perto é o que está chegando", () => {
    expect(ler("bar 50 25/06").data <= HOJE).toBe(true);
    expect(ler("bar 50 25/12")).toMatchObject({ data: "2026-12-25", vencimento: "2026-12-25" });
  });

  it("aprende com regras do usuário", () => {
    expect(interpretarTexto("bar 50", HOJE, [{ padrao: "bar", categoria: "Lazer" }])!.categoria).toBe("Lazer");
  });

  it("sem valor devolve valor nulo (o formulário pede)", () => {
    expect(ler("uber").valorCentavos).toBeNull();
  });

  it("dia que não existe nunca vira data", () => {
    // 08/12: o dia 31 mais recente seria de novembro, que termina no 30.
    expect(ler("aluguel 1200 dia 31").data).toBe("2026-11-30");
    expect(ler("luz 120 31/02").data).toBe(HOJE);
    expect(ler("mercado 80 dia 40")).toMatchObject({ data: HOJE, valorCentavos: 8000 });
    expect(interpretarTexto("festa 90 29/02", "2027-03-05", [])!.data).toBe("2024-02-29");
  });

  it.each([
    ["compra 45,90 dia 3 de novembro", { data: "2026-11-03", descricao: "Compra", valorCentavos: 4590 }],
    ["3 de novembro mercado 40", { data: "2026-11-03", descricao: "Mercado" }],
    ["cinema 40 amanhã", { data: "2026-12-09", descricao: "Cinema" }],
    ["paguei 80 de luz ontem à noite", { data: "2026-12-07", descricao: "Luz" }],
    ["pão 8 hj", { data: HOJE, descricao: "Pão" }],
  ])("data dita por extenso: %s", (frase, esperado) => expect(ler(frase)).toMatchObject(esperado));

  it.each([
    ["ana me pagou 50", { descricao: "Ana", pessoa: "Ana" }],
    ["o joão me fez um pix de 80", { pessoa: "João", formaPagamento: "pix", valorCentavos: 8000 }],
    ["minha mãe me deu 100", { pessoa: "Mãe" }],
    ["me pagaram 300", { descricao: "Entrada", pessoa: null }],
    ["vendi a bike por 700", { descricao: "Venda de bike", pessoa: null }],
    ["venda do sofá 300", { descricao: "Venda do sofá", pessoa: null }],
    ["reembolso 45,90", { descricao: "Reembolso" }],
    ["estorno netflix 55,90", { descricao: "Estorno netflix" }],
    ["peguei 50 emprestado do leo", { descricao: "Empréstimo", pessoa: "Leo" }],
    ["recebi 500 da ana pelo freela", { descricao: "Freela", pessoa: "Ana" }],
    ["recebi meu salário 3500", { descricao: "Salário" }],
  ])("dinheiro que entrou: %s", (frase, esperado) => expect(ler(frase)).toMatchObject({ tipo: "entrada", ...esperado }));

  it.each([
    ["paguei 100 pro joão pelo conserto", { descricao: "Conserto", pessoa: "João" }],
    ["uber para casa 18", { descricao: "Uber para casa", pessoa: null, categoria: "Transporte" }],
    ["passagem para Santos 90", { descricao: "Passagem para Santos", pessoa: null }],
    ["ônibus para o trabalho 5", { descricao: "Ônibus para o trabalho", pessoa: null, categoria: "Transporte" }],
    ["material para obra 300", { descricao: "Material para obra", pessoa: null }],
    ["remédio para dor 15", { pessoa: null, categoria: "Saúde" }],
    ["presente para ana 50", { descricao: "Presente", pessoa: "Ana", categoria: "Compras" }],
    ["bolo para minha mãe 40", { descricao: "Bolo", pessoa: "Mãe" }],
    ["pagamento para joão 100", { pessoa: "João" }],
    ["emprestei 50 pro leo", { descricao: "Empréstimo", pessoa: "Leo" }],
    ["devolvi 50 pra ana", { descricao: "Devolução", pessoa: "Ana" }],
    ["paguei o cartão 900", { ehPagamentoFatura: true, categoria: "Cartão de crédito", formaPagamento: null }],
    ["paguei no cartão 50", { ehPagamentoFatura: false, formaPagamento: "credito" }],
    ["peguei 30 no mercado", { descricao: "Mercado", categoria: "Alimentação" }],
  ])("dinheiro que saiu: %s", (frase, esperado) => expect(ler(frase)).toMatchObject({ tipo: "saida", ...esperado }));
});
