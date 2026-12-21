import { afterEach, describe, expect, it, vi } from "vitest";
import { redeInterna } from "./config";

afterEach(() => vi.unstubAllGlobals());

describe("redeInterna", () => {
  it("sem endereço interno não muda nada", () => {
    expect(redeInterna("http://127.0.0.1:54321", undefined)).toEqual({});
    expect(redeInterna("http://127.0.0.1:54321", " ")).toEqual({});
  });

  it("troca só o endereço do Supabase, mantendo caminho, método e cabeçalhos", async () => {
    const chamadas: Request[] = [];
    vi.stubGlobal("fetch", async (e: RequestInfo, i?: RequestInit) => {
      chamadas.push(new Request(e, i));
      return new Response("ok");
    });
    const { global: rede } = redeInterna("http://127.0.0.1:54321", "http://host.docker.internal:54321/");
    await rede!.fetch("http://127.0.0.1:54321/rest/v1/contas?select=id", { headers: { apikey: "x" } });
    await rede!.fetch(new Request("http://127.0.0.1:54321/auth/v1/token", { method: "POST", body: "{}" }));
    await rede!.fetch("http://127.0.0.1:5432/outro");
    expect(chamadas.map((r) => [r.method, r.url])).toEqual([
      ["GET", "http://host.docker.internal:54321/rest/v1/contas?select=id"],
      ["POST", "http://host.docker.internal:54321/auth/v1/token"],
      ["GET", expect.stringMatching(/^http:\/\/127\.0\.0\.1:5432\/outro/)],
    ]);
    expect(chamadas[0].headers.get("apikey")).toBe("x");
  });
});
