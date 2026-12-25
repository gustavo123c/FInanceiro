import { describe, expect, it } from "vitest";
import { chaveBemEscrita, codigoDeEnvio, sortearChave } from "./chave";
import { NovoLancamento, fazerCursor, lerCursor } from "./contrato";
import { type Contexto, dizerGravado, montarPedido } from "./lancar";
import { montarOpenapi } from "./openapi";

const C1 = "00000000-0000-4000-8000-000000000001";
const C2 = "00000000-0000-4000-8000-000000000002";
const T = "00000000-0000-4000-8000-000000000003";
const contexto: Contexto = {
  empresa: { id: C1, nome: "Casa" },
  chave: { nome: "Atalho", pode_lancar: true, expira_em: "" },
  modo_cartao: "por_compra",
  categorias: [
    { id: T, nome: "Transporte" },
    { id: C1, nome: "Alimentação" },
  ],
  contas: [
    { id: C1, nome: "Conta corrente", tipo: "corrente", saldo_centavos: 0 },
    { id: C2, nome: "Poupança", tipo: "poupanca", saldo_centavos: 0 },
  ],
  regras: [],
};
const agora = { hoje: "2026-12-25", hora: "10:30" };
const pedir = (p: object, envio: string | null = null) => montarPedido(NovoLancamento.parse(p), contexto, agora, envio);

describe("chave", () => {
  it("nasce diferente a cada vez, com o resumo de 64 letras, e um erro de cópia não passa", () => {
    const a = sortearChave();
    expect(a.chave).toMatch(/^saldo_[0-9A-Za-z]{46}$/);
    expect(a.resumo).toMatch(/^[0-9a-f]{64}$/);
    expect(a.chave.startsWith(a.inicio)).toBe(true);
    expect(sortearChave().chave).not.toBe(a.chave);
    expect(chaveBemEscrita(a.chave)).toBe(true);
    const trocada = a.chave.slice(0, 20) + (a.chave[20] === "a" ? "b" : "a") + a.chave.slice(21);
    expect(chaveBemEscrita(trocada)).toBe(false);
    expect(chaveBemEscrita("saldo_curta")).toBe(false);
  });

  it("o mesmo código de envio vira sempre o mesmo uuid válido", () => {
    expect(codigoDeEnvio("pedido 1")).toBe(codigoDeEnvio("pedido 1"));
    expect(codigoDeEnvio("pedido 1")).not.toBe(codigoDeEnvio("pedido 2"));
    expect(codigoDeEnvio("x")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("lançar pela API", () => {
  it("frase: valor, dia, categoria e conta saem como na tela", () => {
    const { linhas } = pedir({ texto: "uber 24,50 ontem" }, "e");
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      tipo: "saida",
      valor_centavos: 2450,
      data: "2026-12-24",
      descricao: "Uber",
      categoria_id: T,
      conta_id: C1,
      hora: null,
      envio_id: "e",
      chave_dedup: `2026-12-24|2450|uber|${C1}`,
    });
  });

  it("campos mandam na frase, e nome vale sem acento", () => {
    const r = pedir({ texto: "uber 24,50 ontem", valor_centavos: 3000, data: "2026-12-01", categoria: "alimentacao", conta: "poupanca", pessoa: "ana" });
    expect(r.linhas[0]).toMatchObject({ valor_centavos: 3000, data: "2026-12-01", categoria_id: C1, conta_id: C2 });
    expect([r.pessoa, r.pessoaNormalizada]).toEqual(["Ana", "ana"]);
  });

  it("parcelas: uma linha por mês, somando o total, e só a primeira leva o código de envio", () => {
    const { linhas } = pedir({ texto: "geladeira 1000 em 3x" }, "e");
    expect(linhas.map((l) => l.data)).toEqual(["2026-12-25", "2027-01-25", "2027-02-25"]);
    expect(linhas.reduce((s, l) => s + l.valor_centavos, 0)).toBe(100000);
    expect(linhas.map((l) => l.envio_id)).toEqual(["e", null, null]);
  });

  it("sem data fica na espera; categoria null não recebe sugestão", () => {
    expect(pedir({ valor_centavos: 100, descricao: "Uber", data: null }).linhas[0].data).toBeNull();
    expect(pedir({ valor_centavos: 100, descricao: "Uber", categoria: null }).linhas[0].categoria_id).toBeNull();
    expect(pedir({ valor_centavos: 100, descricao: "Uber" }).linhas[0].categoria_id).toBe(T);
  });

  it("recusa explicando", () => {
    expect(() => pedir({ texto: "uber" })).toThrow(/Não achei o valor/);
    expect(() => pedir({ valor_centavos: 100, conta: "Itaú" })).toThrow(/Opções: Conta corrente, Poupança/);
    expect(() => pedir({ valor_centavos: 100, tipo: "transferencia" })).toThrow(/conta_destino/);
    expect(() => pedir({ valor_centavos: 100, tipo: "transferencia", conta_destino: "Conta corrente" })).toThrow(/diferentes/);
    expect(() => pedir({ descricao: "x" })).toThrow(/texto ou valor_centavos/);
    expect(() => pedir({ valor_centavos: 100, valor: 1 })).toThrow(); // campo desconhecido: melhor avisar que ignorar
    expect(() => pedir({ valor_centavos: 24.5 })).toThrow();
  });
});

it("cursor vai e volta, com e sem data, e um inventado é recusado", () => {
  expect(lerCursor(fazerCursor({ data: "2026-12-01", id: C1 }))).toEqual({ cursor_data: "2026-12-01", cursor_id: C1 });
  expect(lerCursor(fazerCursor({ data: null, id: C1 }))).toEqual({ cursor_data: null, cursor_id: C1 });
  expect(lerCursor("abc")).toBeNull();
});

it("a documentação aponta só para esquemas que existem e descreve todas as rotas", () => {
  const doc = montarOpenapi("https://x.test");
  const texto = JSON.stringify(doc);
  const usados = new Set([...texto.matchAll(/#\/components\/schemas\/(\w+)/g)].map((m) => m[1]));
  expect([...usados].filter((n) => !(n in doc.components.schemas))).toEqual([]);
  expect(Object.keys(doc.paths)).toEqual(["/eu", "/lancamentos", "/lancamentos/{id}", "/lancamentos/{id}/cancelar", "/contas", "/categorias", "/resumo"]);
  expect(texto).not.toContain('"$schema"');
  const novo = doc.components.schemas.NovoLancamento as { properties: object; additionalProperties: boolean };
  expect(novo.properties).toHaveProperty("texto");
  expect(novo.additionalProperties).toBe(false);
});

describe("frase de volta, para a Siri ler", () => {
  const base = {
    id: "00000000-0000-4000-8000-000000000001",
    tipo: "saida" as const,
    valor_centavos: 2450,
    data: "2026-12-24",
    vencimento: null,
    descricao: "Uber",
    situacao: "pago" as const,
    forma_pagamento: null,
    observacao: null,
    pagamento_de_fatura: false,
    reembolso_de_id: null,
    categoria: { id: "00000000-0000-4000-8000-000000000002", nome: "Transporte" },
    conta: null,
    conta_destino: null,
    pessoa: null,
    criado_em: "2026-12-25T12:00:00Z",
  };
  it.each([
    [[base], false, "Uber, R$ 24,50, em Transporte, ontem."],
    [[base], true, "Já estava lançado: Uber, R$ 24,50, em Transporte, ontem."],
    [[{ ...base, categoria: null }, base], false, "Uber, 2 parcelas de R$ 24,50, ontem."],
    [[{ ...base, tipo: "entrada" as const, categoria: null, descricao: "Caio", data: null }], false, "Caio, R$ 24,50, entrada, na espera."],
  ])("%#", (l, repetido, frase) => {
    expect(dizerGravado(l, repetido, "2026-12-25")).toBe(frase);
  });
});
