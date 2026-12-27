import { describe, expect, it } from "vitest";
import { lerProcura, nomesQueCasam } from "./busca";

describe("busca geral", () => {
  it("separa as palavras, sem acento nem sinais do filtro do banco", () => {
    expect(lerProcura("Pão do João")).toEqual({ palavras: ["pao", "do", "joao"], valorCentavos: null });
    expect(lerProcura("100%_x").palavras.join("")).toBe("100x");
  });
  it.each([
    ["35", 3500],
    ["35,90", 3590],
    ["R$ 1.204", 120400],
    ["0", null],
    ["uber 35", null],
  ])("valor em %s", (q, v) => expect(lerProcura(q).valorCentavos).toBe(v));
  it("acha a categoria pelo começo do nome", () => {
    const cats = [{ nome: "Transporte" }, { nome: "Transferência para pessoas" }, { nome: "Alimentação" }];
    const nomes = (q: string) => nomesQueCasam(cats, lerProcura(q).palavras).map((c) => c.nome);
    expect(nomes("transp")).toEqual(["Transporte"]);
    expect(nomes("alimentacao")).toEqual(["Alimentação"]);
    expect(nomes("tr")).toEqual([]);
    expect(nomes("porte")).toEqual([]);
  });
});
