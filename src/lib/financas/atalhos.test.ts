import { describe, expect, it } from "vitest";
import { atalhosFrequentes } from "./atalhos";

const l = (descricao: string | null, valor: number, cat: string | null = null, tipo = "saida") => ({
  descricao,
  tipo,
  valor_centavos: valor,
  categoria_id: cat,
});

describe("atalhos do novo lançamento", () => {
  it("junta descrições iguais (sem acento/maiúscula) e usa o valor e a categoria mais comuns", () => {
    const a = atalhosFrequentes([
      l("Uber", 2500, "t"),
      l("uber", 3100, "t"),
      l("Café", 800),
      l("UBER", 2500, null),
      l("Padaria", 1200, "c"),
      l("padaria", 1200, "c"),
    ]);
    expect(a).toEqual([
      { descricao: "Uber", tipo: "saida", valorCentavos: 2500, categoriaId: "t" },
      { descricao: "Padaria", tipo: "saida", valorCentavos: 1200, categoriaId: "c" },
    ]);
  });

  it("não sugere valor quando ele muda de uma vez para outra", () => {
    const valor = (...v: number[]) => atalhosFrequentes(v.map((x) => l("Ônibus", x)))[0].valorCentavos;
    expect(valor(1800, 960)).toBeNull();
    expect(valor(1800, 1800, 960, 1420)).toBeNull();
    expect(valor(960, 1800, 1800)).toBe(1800);
  });

  it("ignora transferência, sem descrição e o que só aconteceu uma vez", () => {
    expect(atalhosFrequentes([l(null, 100), l(null, 100), l("Pix", 100, null, "transferencia"), l("Pix", 100, null, "transferencia"), l("Único", 5)])).toEqual(
      [],
    );
  });

  it("separa entrada e gasto com a mesma descrição", () => {
    const a = atalhosFrequentes([l("Caio", 100, null, "entrada"), l("Caio", 100, null, "entrada"), l("Caio", 50), l("Caio", 50)]);
    expect(a.map((x) => x.tipo)).toEqual(["entrada", "saida"]);
  });
});
