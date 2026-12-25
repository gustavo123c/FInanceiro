import { describe, expect, it } from "vitest";
import { lerVarias, separarCompras } from "./varias";

const HOJE = "2026-12-25";
const ler = (t: string) => lerVarias(t, "saida", HOJE)?.map((l) => [l.descricao, l.valorCentavos, l.tipo]) ?? null;

describe("várias compras na mesma frase", () => {
  it.each([
    [
      "gás 110 e água 20",
      [
        ["Gás", 11000, "saida"],
        ["Água", 2000, "saida"],
      ],
    ],
    [
      "mercado 50,30, padaria 12 e uber 24,50",
      [
        ["Mercado", 5030, "saida"],
        ["Padaria", 1200, "saida"],
        ["Uber", 2450, "saida"],
      ],
    ],
    [
      "gastei 50 no mercado e 20 no uber",
      [
        ["Mercado", 5000, "saida"],
        ["Uber", 2000, "saida"],
      ],
    ],
    [
      "arroz e feijão 30 e gás 110",
      [
        ["Arroz e feijão", 3000, "saida"],
        ["Gás", 11000, "saida"],
      ],
    ],
    [
      "comprei 2 camisetas 80 e 1 calça 120",
      [
        ["2 camisetas", 8000, "saida"],
        ["1 calça", 12000, "saida"],
      ],
    ],
    [
      "salário 3000 e aluguel 1200",
      [
        ["Salário", 300000, "entrada"],
        ["Aluguel", 120000, "saida"],
      ],
    ],
    [
      "gás cento e dez reais e água vinte reais",
      [
        ["Gás", 11000, "saida"],
        ["Água", 2000, "saida"],
      ],
    ],
    [
      "geladeira 3000 em 10x e frete 50",
      [
        ["Geladeira", 300000, "saida"],
        ["Frete", 5000, "saida"],
      ],
    ],
  ])("%s", (frase, esperado) => {
    expect(ler(frase)).toEqual(esperado);
  });

  it("o verbo de entrada vale para as próximas; quem tem o seu, usa o seu", () => {
    const r = lerVarias("recebi 50 da Ana e 30 do Caio", "saida", HOJE)!;
    expect(r.map((l) => [l.tipo, l.pessoa, l.valorCentavos])).toEqual([
      ["entrada", "Ana", 5000],
      ["entrada", "Caio", 3000],
    ]);
    expect(ler("recebi 500 da Ana e gastei 100 no mercado")?.map((l) => l[2])).toEqual(["entrada", "saida"]);
    expect(ler("Caio me deve 50 e Ana me deve 30")?.map((l) => l[1])).toEqual([5000, 3000]);
  });

  it("dia e forma de pagamento ditos uma vez", () => {
    const de = (t: string) => lerVarias(t, "saida", HOJE)!.map((l) => [l.data, l.formaPagamento]);
    expect(de("ontem gás 110 e água 20")).toEqual([
      ["2026-12-24", null],
      ["2026-12-24", null],
    ]);
    expect(de("gás 110 e água 20 ontem no pix")).toEqual([
      ["2026-12-24", "pix"],
      ["2026-12-24", "pix"],
    ]);
    expect(de("gás 110 ontem e água 20 hoje")).toEqual([
      ["2026-12-24", null],
      ["2026-12-25", null],
    ]);
    expect(de("mercado 50 no pix e uber 20 no crédito")).toEqual([
      [HOJE, "pix"],
      [HOJE, "credito"],
    ]);
  });

  it.each([
    "uber 24 e 50",
    "padaria 12 reais e 90 centavos",
    "3 pizzas e 2 refrigerantes 90",
    "arroz, feijão e leite 45",
    "mercado 50 e padaria",
    "uber 20 ida e volta",
    "jantar dia 3 e cinema 80",
    "mercado e farmácia 80 ontem",
    "uber 24,50 ontem",
    "gás e água",
    "tênis 6 vezes 420",
    "presente da Ana e do Caio 100",
    "Uber vinte e quatro e cinquenta",
    "",
  ])("uma só: %s", (frase) => {
    expect(ler(frase)).toBeNull();
  });

  it("não perde nenhum pedaço do texto", () => {
    expect(separarCompras("gás 110 e uber 20 ida e volta").join(" | ")).toBe("gás 110 | uber 20 ida e volta");
  });
});
