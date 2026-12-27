import { describe, expect, it } from "vitest";
import { corDoAvatar, descreverMudancas, iniciais } from "./atividade";

describe("descreverMudancas", () => {
  it("traduz status, valor e datas para leitura humana", () => {
    const m = descreverMudancas(
      { status: "pendente", valor_centavos: 2450, vencimento: "2026-12-10" },
      { status: "aprovado", valor_centavos: 2100, vencimento: null },
    );
    expect(m).toEqual([
      { campo: "Status", coluna: "status", de: "Pendente", para: "Aprovado" },
      { campo: "Valor", coluna: "valor_centavos", de: "R$ 24,50", para: "R$ 21,00" },
      { campo: "Vencimento", coluna: "vencimento", de: "10/12/2026", para: null },
    ]);
  });

  it("campo que não mudou fica de fora", () => {
    expect(descreverMudancas({ descricao: "Jantar", valor_centavos: 100 }, { descricao: "Jantar", valor_centavos: 200 }).map((m) => m.coluna)).toEqual([
      "valor_centavos",
    ]);
  });

  it("ignora colunas técnicas", () => {
    expect(descreverMudancas({ chave_dedup: "a", empresa_id: "x" }, { chave_dedup: "b", empresa_id: "y" })).toEqual([]);
  });
});

describe("avatares", () => {
  it("usa primeira e última inicial", () => {
    expect(iniciais("Ana Paula Lima")).toBe("AL");
    expect(iniciais("rafael")).toBe("R");
    expect(iniciais("  ")).toBe("?");
  });

  it("dá sempre a mesma cor para a mesma pessoa", () => {
    expect(corDoAvatar("abc")).toBe(corDoAvatar("abc"));
    expect(corDoAvatar("abc")).toMatch(/^#[0-9a-f]{6}$/);
  });
});
