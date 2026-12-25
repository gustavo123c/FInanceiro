import { expect, it } from "vitest";
import { categoriaDaLista, comNomesDasCategorias, sugerirCategoria } from "./categorias";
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

it.each([
  ["2 cafés", "Alimentação"],
  ["pão de queijo", "Alimentação"],
  ["cachorro quente", "Alimentação"],
  ["3 camisetas", "Compras"],
  ["seguro do carro", "Transporte"],
  ["água de coco", "Alimentação"],
  ["conta de água", "Moradia"],
  ["ração do cachorro", "Pets"],
  ["corte de cabelo", "Beleza"],
])("%s → %s", (texto, categoria) => expect(sugerirCategoria(texto)).toBe(categoria));

it("“Beleza” e “Pets” só aparecem para quem criou uma categoria assim", () => {
  expect(categoriaDaLista(sugerirCategoria("barbeiro"), ["Lazer"])).toBeNull();
  expect(categoriaDaLista(sugerirCategoria("barbeiro"), ["Lazer", "Cuidados pessoais"])).toBe("Cuidados pessoais");
  const [item] = lerPlanilha([["04/12/2026", "Barbeiro", "40,00"]], {
    hoje: "2026-12-10",
    mapa: { data: 0, descricao: 1, valor: 2 },
    linhaCabecalho: -1,
    sentidoPositivo: "saida",
    categorias: ["Lazer"],
  });
  expect(item.categoria).not.toBe("Beleza");
});

it("a categoria que a pessoa criou é reconhecida pelo nome", () => {
  const sugerir = (t: string, regras: { padrao: string; categoria: string }[] = []) =>
    sugerirCategoria(t, comNomesDasCategorias(regras, ["Mercado", "Comida", "Academia", "Casa", "Lazer"]));
  expect(sugerir("Mercado")).toBe("Mercado");
  expect(sugerir("academia do bairro")).toBe("Academia");
  expect(sugerir("Casa de carnes")).toBe("Alimentação");
  expect(sugerir("academia", [{ padrao: "academia", categoria: "Lazer" }])).toBe("Lazer");
});
