import { describe, expect, it, vi } from "vitest";
import { emLotes, enviarLotes, porTamanho } from "./importar-lotes";

const semEspera = async () => {};

describe("importação em lotes", () => {
  it("divide sem perder nem repetir linha, cada lote com o seu código", () => {
    const itens = Array.from({ length: 1201 }, (_, i) => i);
    const lotes = emLotes(itens, 500);
    expect(lotes.map((l) => l.itens.length)).toEqual([500, 500, 201]);
    expect(lotes.flatMap((l) => l.itens)).toEqual(itens);
    expect(new Set(lotes.map((l) => l.id)).size).toBe(3);
  });

  it("rede oscilando: repete o mesmo lote, com o mesmo código, e termina", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const lotes = emLotes([1, 2, 3], 1);
    const recebidos: string[] = [];
    let quedas = 2;
    const r = await enviarLotes(lotes, {
      esperar: semEspera,
      enviar: async (l) => {
        recebidos.push(l.id);
        if (l === lotes[1] && quedas-- > 0) throw new TypeError("Failed to fetch");
        return { ok: true };
      },
    });
    expect(r).toEqual({ ok: true });
    expect(recebidos).toEqual([lotes[0].id, lotes[1].id, lotes[1].id, lotes[1].id, lotes[2].id]);
  });

  it("queda longa: para no lote sem resposta e continua dele", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const lotes = emLotes([1, 2, 3], 1);
    let fora = true;
    const prontos: number[] = [];
    const enviar = vi.fn(async (l: (typeof lotes)[number]) => {
      if (fora && l === lotes[1]) throw new TypeError("Failed to fetch");
      return { ok: true as const };
    });
    const parou = await enviarLotes(lotes, { enviar, esperar: semEspera, aoAvancar: (n) => prontos.push(n) });
    expect(parou).toMatchObject({ ok: false, proximo: 1 });
    fora = false;
    expect(await enviarLotes(lotes, { inicio: 1, enviar, esperar: semEspera, aoAvancar: (n) => prontos.push(n) })).toEqual({ ok: true });
    expect(prontos).toEqual([1, 2, 3]);
    expect(enviar).toHaveBeenLastCalledWith(lotes[2], { primeiro: false, ultimo: true });
  });

  it("recusa do servidor não é repetida", async () => {
    const enviar = vi.fn(async () => ({ ok: false as const, erro: "O plano permite 300" }));
    expect(await enviarLotes(emLotes([1]), { enviar, esperar: semEspera })).toEqual({ ok: false, erro: "O plano permite 300", proximo: 0 });
    expect(enviar).toHaveBeenCalledTimes(1);
  });
});

describe("porTamanho", () => {
  it("mantém o pedido abaixo de 8 mil caracteres sem perder nem repetir nada", () => {
    const chaves = Array.from({ length: 1000 }, (_, i) => `2026-12-25|${1000 + i}|pão de açúcar ${i}|00000000-0000-4000-8000-000000000007`);
    const grupos = porTamanho(chaves);
    expect(grupos.flat()).toEqual(chaves);
    for (const g of grupos) expect(new URLSearchParams({ chave_dedup: `in.(${g.map((x) => `"${x}"`).join(",")})` }).toString().length).toBeLessThan(7000);
  });

  it("lista vazia não faz pedido, e um texto enorme vai sozinho", () => {
    expect(porTamanho([])).toEqual([]);
    expect(porTamanho(["a", "b".repeat(7000), "c"])).toEqual([["a"], ["b".repeat(7000)], ["c"]]);
  });
});
