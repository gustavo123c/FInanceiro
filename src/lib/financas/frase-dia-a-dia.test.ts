import { describe, expect, it } from "vitest";
import { lerFrase } from "./frase";
import { lerVarias } from "./varias";

const HOJE = "2026-12-31"; // quinta-feira
const ler = (t: string) => lerFrase(t, "saida", HOJE);

describe("frases do dia a dia", () => {
  it.each([
    ["aluguel 1,2 mil", 120000, "Aluguel"],
    ["moto 12 mil", 1200000, "Moto"],
    ["geladeira 2 mil em 10x", 200000, "Geladeira"],
    ["uber 12 + 15", 2700, "Uber"],
    ["uber 12,50+15 ontem", 2750, "Uber"],
    ["mil reais de aluguel", 100000, "Aluguel"],
    ["conta de luz 180 paga", 18000, "Conta de luz"],
    ["academia 99,90 todo mês", 9990, "Academia"],
  ])("%s", (t, valorCentavos, descricao) => expect(ler(t)).toMatchObject({ valorCentavos, descricao, vencimento: null }));

  it("duas compras com + continuam sendo duas", () => {
    expect(lerVarias("gás 110 + água 20", "saida", HOJE)?.map((l) => l.valorCentavos)).toEqual([11000, 2000]);
    expect(lerVarias("champanhe 45 e gelo 10", "saida", HOJE)?.map((l) => l.categoria)).toEqual(["Alimentação", "Alimentação"]);
  });
  it("o que ainda não foi pago fica em aberto", () => {
    expect(ler("luz 180 ainda não paguei")).toMatchObject({ descricao: "Luz", valorCentavos: 18000, vencimento: HOJE });
    expect(ler("luz 180 vence dia 10 ainda não paguei")).toMatchObject({ descricao: "Luz", vencimento: "2027-01-10" });
  });
  it('dia e mês sem o "de", só quando sobra outro número', () => {
    expect(ler("25 dezembro panetone 30")).toMatchObject({ data: "2026-12-25", descricao: "Panetone", valorCentavos: 3000, categoria: "Alimentação" });
    expect(ler("aluguel 30 janeiro")).toMatchObject({ valorCentavos: 3000 });
  });
  it("todo dia 10 é a vez de agora", () => {
    expect(ler("netflix 55,90 todo dia 10")).toMatchObject({ descricao: "Netflix", data: "2026-12-10" });
  });
  it("cofrinho é guardar, natal não é uma pessoa e garrafinha não é conta de água", () => {
    expect(ler("cofrinho 50")).toMatchObject({ tipo: "investimento", valorCentavos: 5000 });
    expect(ler("ganhei 50 de natal")).toMatchObject({ tipo: "entrada", pessoa: null });
    expect(ler("água 3")?.categoria).toBe("Alimentação");
    expect(ler("água 85")?.categoria).toBe("Moradia");
  });
});
