import { describe, expect, it } from "vitest";
import { compararCategorias, foraDoNormal, rotuloComparacao } from "./comparativo";

describe("comparativo de categorias", () => {
  it("compara com a média dos meses que tiveram gastos", () => {
    const r = compararCategorias(
      [
        { categoria: "Mercado", total: 60000 },
        { categoria: "Lazer", total: 9000 },
        { categoria: "Pets", total: 5000 },
      ],
      [
        [
          { categoria: "Mercado", total: 40000 },
          { categoria: "Lazer", total: 10000 },
        ],
        [{ categoria: "Mercado", total: 60000 }],
        [], // mês sem uso: não puxa a média para baixo
      ],
    );
    expect(r.get("Mercado")).toEqual({ tipo: "media", media: 50000, variacao: 0.2 });
    expect(r.get("Lazer")).toEqual({ tipo: "media", media: 5000, variacao: 0.8 });
    expect(r.get("Pets")).toEqual({ tipo: "nova" });
  });

  it("sem meses anteriores não compara", () => {
    expect(compararCategorias([{ categoria: "Mercado", total: 1 }], [[], []]).size).toBe(0);
  });

  it("rótulos", () => {
    expect(rotuloComparacao({ tipo: "media", media: 100, variacao: 0.05 })).toEqual({ texto: "na média", tom: "neutro" });
    expect(rotuloComparacao({ tipo: "media", media: 100, variacao: 0.32 })).toEqual({ texto: "32% acima da média", tom: "acima" });
    expect(rotuloComparacao({ tipo: "media", media: 100, variacao: -0.4 })).toEqual({ texto: "40% abaixo da média", tom: "abaixo" });
    expect(rotuloComparacao({ tipo: "media", media: 100, variacao: 1.5 })).toEqual({ texto: "2,5× a média", tom: "acima" });
    expect(rotuloComparacao({ tipo: "nova" }).texto).toBe("nova este mês");
  });
});

describe("gasto fora do normal", () => {
  const hist = [8000, 9000, 7500, 8500, 10000, 9500];
  it("avisa quando é bem acima da mediana", () => {
    expect(foraDoNormal(30000, hist)).toBe(8750);
  });
  it("não avisa perto do normal, com pouco histórico ou diferença pequena", () => {
    expect(foraDoNormal(15000, hist)).toBeNull();
    expect(foraDoNormal(30000, hist.slice(0, 4))).toBeNull();
    expect(foraDoNormal(1000, [300, 300, 300, 300, 300])).toBeNull(); // 3,3× mas só R$ 7 a mais
  });
  it("o gasto que é sempre alto não é novidade; se subir muito, é", () => {
    expect(foraDoNormal(30000, hist, [29000])).toBeNull();
    expect(foraDoNormal(60000, hist, [29000])).toBe(8750);
  });
});
