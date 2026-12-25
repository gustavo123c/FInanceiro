import { describe, expect, it } from "vitest";
import type { TransacaoVista } from "../tipos-app";
import { prazo } from "./datas";
import { agruparPorDia, efeitoNoSaldo, filtrarLista, totaisDaLista, type Filtros } from "./lista";

let n = 0;
const t = (x: Partial<TransacaoVista>) =>
  ({
    id: String(++n),
    tipo: "saida",
    valorCentavos: 1000,
    data: "2026-12-24",
    descricao: "Café",
    status: "pago",
    conferido: false,
    prioridade: "media",
    ...x,
  }) as TransacaoVista;
const cafe = t({ categoria: "Comida", contaId: "a" });
const salario = t({ tipo: "entrada", descricao: "Salário", valorCentavos: 500_000, data: "2026-12-05", pessoa: "Ana" });
const cancelado = t({ descricao: "Errado", status: "cancelado" });
const pix = t({ descricao: "Pão", formaPagamento: "pix", valorCentavos: 1250, empreendimentoId: "obra" });
const todos = [cafe, pix, cancelado, salario];
const filtro = (f: Partial<Filtros>) => filtrarLista(todos, { busca: "", marcas: {}, minimo: null, maximo: null, ...f }).map((x) => x.descricao);
const so = (v: string) => new Set([v]);

describe("filtros da lista", () => {
  it("cancelado só aparece quando se pede", () => {
    expect(filtro({})).toEqual(["Café", "Pão", "Salário"]);
    expect(filtro({ marcas: { status: so("cancelado") } })).toEqual(["Errado"]);
  });
  it("busca sem acento, por valor e por forma de pagamento, com todas as palavras", () => {
    expect(filtro({ busca: "pao pix" })).toEqual(["Pão"]);
    expect(filtro({ busca: "12,50" })).toEqual(["Pão"]);
    expect(filtro({ busca: "pao dinheiro" })).toEqual([]);
    expect(filtro({ busca: "  " })).toHaveLength(3);
  });
  it("grupos somam restrições; dentro do grupo, qualquer marca serve", () => {
    expect(filtro({ marcas: { categoria: new Set(["Comida", "Sem categoria"]) } })).toEqual(["Café", "Pão"]);
    expect(filtro({ marcas: { categoria: so("Comida"), conta: so("b") } })).toEqual([]);
    expect(filtro({ marcas: { empreendimento: so("nenhum") } })).toEqual(["Café", "Salário"]);
    expect(filtro({ marcas: { pessoa: new Set() } })).toHaveLength(3);
  });
  it("valor de e até, com as pontas", () => {
    expect(filtro({ minimo: 1000, maximo: 1250 })).toEqual(["Café", "Pão"]);
  });
});

it("cancelado não soma nem mexe no dia", () => {
  expect(totaisDaLista(todos, "por_compra")).toEqual({ entradas: 500_000, gastos: 2250 });
  expect([cafe, salario, cancelado].map((x) => efeitoNoSaldo(x, "por_compra"))).toEqual([-1000, 500_000, 0]);
});

it("agrupa os dias seguidos, na ordem em que vieram", () => {
  expect(agruparPorDia([t({ data: null }), cafe, pix, salario]).map((g) => [g.dia, g.itens.length])).toEqual([
    [null, 1],
    ["2026-12-24", 2],
    ["2026-12-05", 1],
  ]);
});

it("prazo em palavras, também na virada do ano", () => {
  const h = "2026-12-30";
  expect(["2026-12-30", "2026-12-31", "2027-01-02", "2026-12-29", "2026-12-20"].map((d) => prazo(d, h))).toEqual([
    "hoje",
    "amanhã",
    "em 3 dias",
    "ontem",
    "há 10 dias",
  ]);
});
