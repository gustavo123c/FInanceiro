import { describe, expect, it } from "vitest";
import { lerPaginado } from "./paginas";

const banco = (total: number, pedidos: number[] = []) => {
  const linhas = Array.from({ length: total }, (_, i) => i);
  return async (de: number, ate: number) => {
    pedidos.push(de);
    return { data: linhas.slice(de, ate + 1), error: null };
  };
};

describe("leitura em páginas", () => {
  it.each([0, 1, 999, 1000, 1001, 4999, 5000, 5001, 12345])("traz as %i linhas, na ordem e sem repetir", async (total) => {
    const r = await lerPaginado(banco(total));
    expect(r).toHaveLength(total);
    expect(r.every((x, i) => x === i)).toBe(true);
  });
  it("uma página incompleta não pede mais nada", async () => {
    const pedidos: number[] = [];
    await lerPaginado(banco(40, pedidos));
    expect(pedidos).toEqual([0]);
  });
  it("falha no meio vira erro, e não uma lista cortada", async () => {
    const ok = banco(9000);
    await expect(lerPaginado((de, ate) => (de === 3000 ? Promise.resolve({ data: null, error: { message: "caiu" } }) : ok(de, ate)))).rejects.toThrow();
  });
  it("erro depois do fim não atrapalha", async () => {
    const ok = banco(1500);
    const r = await lerPaginado((de, ate) => (de > 1500 ? Promise.resolve({ data: null, error: { message: "fora" } }) : ok(de, ate)));
    expect(r).toHaveLength(1500);
  });
});
