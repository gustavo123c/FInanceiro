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

  it("dd/mm no futuro vira ano anterior", () => {
    expect(ler("bar 50 25/12").data).toBe("2025-12-25");
  });

  it("aprende com regras do usuário", () => {
    expect(interpretarTexto("bar 50", HOJE, [{ padrao: "bar", categoria: "Lazer" }])!.categoria).toBe("Lazer");
  });

  it("sem valor devolve valor nulo (o formulário pede)", () => {
    expect(ler("uber").valorCentavos).toBeNull();
  });
});
