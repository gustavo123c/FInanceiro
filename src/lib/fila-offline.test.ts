import { beforeEach, describe, expect, it, vi } from "vitest";
import { adicionarNaFila, ehErroDeRede, envioDaFila, lerFila, marcarErroNaFila, tirarDaFila, type DadosFila, type ItemFila } from "./fila-offline";

const dados = { descricao: "Mercado", valorCentavos: 4250, empresaId: "e1", envioId: "11111111-1111-4111-8111-111111111111" } as DadosFila;

beforeEach(() => {
  const guardado = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
    removeItem: (k: string) => void guardado.delete(k),
  });
  vi.stubGlobal("window", new EventTarget());
});

describe("fila offline", () => {
  it("guarda o motivo da recusa e só sai quando é tirado", () => {
    adicionarNaFila("u", dados, "Mercado R$ 42,50", true, "Atlas");
    adicionarNaFila("u", dados, "Padaria R$ 5,00", false, "Atlas");
    const [a, b] = lerFila("u");
    marcarErroNaFila("u", a.id, "Limite do plano");
    expect(lerFila("u").map((i) => i.erro)).toEqual(["Limite do plano", undefined]);
    expect(lerFila("u")[0]).toMatchObject({ empresaNome: "Atlas", dados });
    tirarDaFila("u", a.id);
    expect(lerFila("u").map((i) => i.id)).toEqual([b.id]);
    expect(lerFila("outra pessoa")).toEqual([]);
  });

  it("reenvia com o mesmo código; item antigo usa o próprio id e ainda confere duplicata", () => {
    const item = { id: "i1", criadoEm: 0, resumo: "", talvezEnviado: true, dados } as ItemFila;
    expect(envioDaFila(item)).toMatchObject({ envioId: dados.envioId, confirmarDuplicata: true });
    const antigo = { ...item, dados: { ...dados, envioId: undefined } };
    expect(envioDaFila(antigo)).toMatchObject({ envioId: "i1", confirmarDuplicata: false });
    expect(envioDaFila({ ...antigo, talvezEnviado: false })).toMatchObject({ envioId: "i1", confirmarDuplicata: true });
  });

  it("separa queda de conexão de defeito no código", () => {
    for (const m of ["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed", "fetch failed"])
      expect(ehErroDeRede(new TypeError(m))).toBe(true);
    expect(ehErroDeRede(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(ehErroDeRede(new Error("An error occurred in the Server Components render."))).toBe(false);
  });
});
