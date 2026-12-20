import { describe, expect, it } from "vitest";
import { cabecalhosSeguranca, cookieSeguro, destinoSeguro } from "./seguranca";

describe("destinoSeguro", () => {
  it("aceita caminhos internos", () => {
    expect(destinoSeguro("/transacoes?mes=2026-12")).toBe("/transacoes?mes=2026-12");
    expect(destinoSeguro("/")).toBe("/");
  });

  it("recusa redirecionamento para outro site", () => {
    const barra = String.fromCharCode(92);
    const tab = String.fromCharCode(9);
    const quebra = String.fromCharCode(10);
    const ruins = ["https://mal.com", "//mal.com", `/${barra}mal.com`, `/${tab}mal`, `/ok${quebra}mal`, "mal.com", "javascript:alert(1)"];
    for (const ruim of ruins) expect(destinoSeguro(ruim)).toBe("/");
  });

  it("usa o padrão quando não há destino", () => {
    expect(destinoSeguro(null, "/entrar")).toBe("/entrar");
  });
});

describe("cabecalhosSeguranca", () => {
  it("bloqueia iframe e libera só o Supabase configurado", () => {
    const h = Object.fromEntries(cabecalhosSeguranca({ supabaseUrl: "https://abc.supabase.co" }).map((c) => [c.key, c.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toContain("connect-src 'self' https://abc.supabase.co/storage/v1/object/upload/sign/;");
    expect(h["Content-Security-Policy"]).toContain("form-action 'self' https://abc.supabase.co");
    expect(h["Content-Security-Policy"]).toContain("upgrade-insecure-requests");
    expect(h["Permissions-Policy"]).toContain("microphone=(self)");
    expect(h["Strict-Transport-Security"]).toBeDefined();
  });

  it("não força HTTPS nem bloqueia eval em desenvolvimento", () => {
    const h = cabecalhosSeguranca({ dev: true });
    expect(h.find((c) => c.key === "Strict-Transport-Security")).toBeUndefined();
    expect(h.find((c) => c.key === "Content-Security-Policy")!.value).toContain("'unsafe-eval'");
  });
});

describe("cookieSeguro", () => {
  it("força httpOnly, SameSite e Secure em produção", () => {
    expect(cookieSeguro({ maxAge: 10, httpOnly: false }, true)).toEqual({ maxAge: 10, httpOnly: true, sameSite: "lax", secure: true, path: "/" });
    expect(cookieSeguro(undefined, false).secure).toBe(false);
  });
});
