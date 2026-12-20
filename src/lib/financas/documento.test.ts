import { describe, expect, it } from "vitest";
import { documentoOculto, formatarDocumento, limparDocumento, problemaDoDocumento } from "./documento";

// Números de exemplo, usados em documentação. Não são de ninguém.
const CPF = "529.982.247-25";
const CNPJ = "11.222.333/0001-81";
const CNPJ_LETRAS = "12.ABC.345/01DE-35";

describe("CPF e CNPJ", () => {
  it("aceita os certos e o campo vazio", () => {
    expect(problemaDoDocumento(CPF, "pf")).toBeNull();
    expect(problemaDoDocumento(CNPJ, "pj")).toBeNull();
    expect(problemaDoDocumento(CNPJ_LETRAS, "pj")).toBeNull();
    expect(problemaDoDocumento("12.abc.345/01de-35")).toBeNull();
    expect(problemaDoDocumento("", "pj")).toBeNull();
  });
  it("recusa dígito errado, números repetidos e o tipo trocado", () => {
    expect(problemaDoDocumento("529.982.247-26", "pf")).toContain("CPF");
    expect(problemaDoDocumento("111.111.111-11", "pf")).toContain("CPF");
    expect(problemaDoDocumento("11.222.333/0001-82", "pj")).toContain("CNPJ");
    expect(problemaDoDocumento(CPF, "pj")).toContain("CNPJ");
    expect(problemaDoDocumento("123")).toContain("CPF ou CNPJ");
  });
  it("formata e esconde", () => {
    expect(formatarDocumento(limparDocumento(CNPJ))).toBe(CNPJ);
    expect(documentoOculto("52998224725")).toBe("•••.982.247-••");
    expect(documentoOculto(null)).toBe("");
  });
});
