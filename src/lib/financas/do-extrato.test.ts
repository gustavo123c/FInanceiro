import { describe, expect, it } from "vitest";
import { resumoDoBanco } from "../bancos/resumo";
import { categoriaSugerida, lancaveis, linhaDoExtrato, type Parecido } from "./do-extrato";

const item = (descricao: string, valorCentavos = -5000, data = "2026-12-28") => ({ id: descricao, contaId: "c1", data, valorCentavos, descricao });
const quais = (itens: ReturnType<typeof item>[], parecidos: Parecido[] = []) =>
  lancaveis(itens, "2026-12-26", parecidos, ["Ana Souza Lima"]).map((i) => i.descricao);
const igual = (datas: string[], ligado = false): Parecido[] => [{ valorCentavos: 5000, datas, ligado }];

describe("gastos do banco que viram lançamento sozinhos", () => {
  it("compra nova entra; dinheiro que entrou e compra de antes esperam", () => {
    expect(quais([item("Padaria"), item("Salário", 5000), item("Mercado", -5000, "2026-12-25")])).toEqual(["Padaria"]);
  });
  it("fatura, investimento e dinheiro entre contas próprias esperam", () => {
    const soltos = ["Pagamento de fatura", "Aplicação CDB", "Transferência mesma titularidade", "Pix enviado ANA SOUZA"];
    expect(quais([...soltos, "Pix enviado Ana Paula"].map((d) => item(d)))).toEqual(["Pix enviado Ana Paula"]);
  });
  it("mesmo valor em data próxima espera, com qualquer descrição", () => {
    expect(quais([item("Padaria")], igual(["2026-12-20"]))).toEqual([]);
    expect(quais([item("Padaria")], igual(["2026-11-20", "2027-01-05"]))).toEqual([]); // vencimento perto
    expect(quais([item("Padaria")], igual(["2026-11-20"]))).toEqual(["Padaria"]);
    expect(quais([item("Padaria", -5001)], igual(["2026-12-28"]))).toEqual(["Padaria"]);
  });
  it("sem data nenhuma pode ser esta compra: espera", () => expect(quais([item("Padaria")], igual([]))).toEqual([]));
  it("o que já tem par no banco só segura a compra do mesmo dia ou do vizinho", () => {
    expect(quais([item("Ônibus")], igual(["2026-12-26"], true))).toEqual(["Ônibus"]);
    expect(quais([item("Ônibus")], igual(["2026-12-27"], true))).toEqual([]);
  });
  it("duas compras iguais que chegam juntas são duas", () => expect(quais([item("Café"), item("Café")])).toHaveLength(2));
});

it("a linha gravada: valor sem sinal, conta certa e transferência nos dois sentidos", () => {
  const p = { descricao: "Farmácia Sol", categoriaId: "k", outraContaId: "c2" };
  expect(linhaDoExtrato("t", item("x"), { ...p, tipo: "saida" })).toMatchObject({
    valor_centavos: 5000,
    conta_id: "c1",
    conta_destino_id: null,
    categoria_id: "k",
    descricao_normalizada: "farmacia sol",
    chave_dedup: "2026-12-28|5000|farmacia sol|c1",
  });
  expect(linhaDoExtrato("t", item("x"), { ...p, tipo: "transferencia" })).toMatchObject({ conta_id: "c1", conta_destino_id: "c2", categoria_id: null });
  expect(linhaDoExtrato("t", item("x", 5000), { ...p, tipo: "transferencia" })).toMatchObject({ conta_id: "c2", conta_destino_id: "c1" });
});

it("categoria: vale o que a pessoa ensinou; sem pista, fica sem", () => {
  const cats = [
    { id: "1", nome: "Mercado" },
    { id: "2", nome: "Lazer" },
  ];
  expect(categoriaSugerida("Bar do Zé", [{ padrao: "bar do ze", categoria: "Lazer" }], cats)).toBe("2");
  expect(categoriaSugerida("Supermercado Modelo", [], cats)).toBe("1");
  expect(categoriaSugerida("Xpto 123", [], cats)).toBeNull();
  expect(categoriaSugerida("Academia Forte", [], [...cats, { id: "9", nome: "Academia" }])).toBe("9");
});

it("o aviso diz o que entrou e o que espera", () => {
  expect(resumoDoBanco(4, 0)).toBe("Chegaram 4 transações novas do banco");
  expect(resumoDoBanco(1, 1)).toBe("1 gasto do banco virou lançamento");
  expect(resumoDoBanco(4, 3)).toBe("3 gastos do banco viraram lançamento. 1 para conferir");
});
