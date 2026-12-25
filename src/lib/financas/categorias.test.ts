import { expect, it } from "vitest";
import { categoriaDaLista } from "./categorias";
import { lerPlanilha } from "./planilha";

it("a sugestão acha a categoria que a pessoa renomeou, e não escolhe entre duas", () => {
  expect(categoriaDaLista("Moradia", ["Moradia", "Casa"])).toBe("Moradia");
  expect(categoriaDaLista("Moradia", ["Casa", "Lazer"])).toBe("Casa");
  expect(categoriaDaLista("Alimentação", ["Comida", "Mercado"])).toBeNull();
  expect(categoriaDaLista("Alimentação", ["Comida"])).toBe("Comida");
  expect(categoriaDaLista("Saúde", ["Casa"])).toBeNull();
  expect(categoriaDaLista(null, ["Casa"])).toBeNull();
});

it("na planilha, a categoria renomeada não vira uma nova", () => {
  const [luz] = lerPlanilha([["04/12/2026", "Conta de luz", "180,00"]], {
    hoje: "2026-12-10",
    mapa: { data: 0, descricao: 1, valor: 2 },
    linhaCabecalho: -1,
    sentidoPositivo: "saida",
    categorias: ["Casa"],
  });
  expect(luz.categoria).toBe("Casa");
});
