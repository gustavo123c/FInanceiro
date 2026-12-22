import { describe, expect, it } from "vitest";
import { interpretarFala, numerosPorExtenso } from "./fala";

const HOJE = "2026-12-12";

describe("números falados", () => {
  it.each([
    ["gastei trinta reais na padaria", "gastei 30 reais na padaria"],
    ["trinta e dois no mercado", "32 no mercado"],
    ["mil e duzentos de salário", "1200 de salário"],
    ["dois mil e quinhentos", "2500"],
    ["vinte e três reais e cinquenta centavos de uber", "23,50 reais de uber"],
    ["trinta e dois e cinquenta no mercado", "32,50 no mercado"],
    ["cem reais", "100 reais"],
    ["comprei um lanche de 20", "comprei um lanche de 20"],
    ["cento e vinte e três", "123"],
    ["uber 23,50 ontem", "uber 23,50 ontem"],
  ])("%s", (fala, esperado) => {
    expect(numerosPorExtenso(fala)).toBe(esperado);
  });
});

describe("frases faladas", () => {
  it("gasto com número por extenso", () => {
    const r = interpretarFala("Gastei trinta e dois reais no mercado ontem", HOJE)!;
    expect([r.tipo, r.valorCentavos, r.data, r.descricao, r.espera]).toEqual(["saida", 3200, "2026-12-11", "Mercado", false]);
  });
  it("alguém me deve: entrada na espera", () => {
    const r = interpretarFala("o Caio me deve cinquenta reais", HOJE)!;
    expect([r.tipo, r.valorCentavos, r.pessoa, r.descricao, r.espera]).toEqual(["entrada", 5000, "Caio", "Caio", true]);
  });
  it("eu devo: gasto na espera", () => {
    const r = interpretarFala("devo 80 pra Ana", HOJE)!;
    expect([r.tipo, r.valorCentavos, r.pessoa, r.espera]).toEqual(["saida", 8000, "Ana", true]);
  });
  it("recebi", () => {
    const r = interpretarFala("recebi duzentos do Caio", HOJE)!;
    expect([r.tipo, r.valorCentavos, r.pessoa]).toEqual(["entrada", 20000, "Caio"]);
  });
});
