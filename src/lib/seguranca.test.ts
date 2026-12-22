import { describe, expect, it } from "vitest";
import { cabecalhosSeguranca, cookieSeguro, destinoSeguro, erroDoBanco, erroSemDados, servicoDePush } from "./seguranca";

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

describe("erroSemDados", () => {
  it("tira do log os valores que o Postgres repete, mas deixa código e nomes de restrição", () => {
    const pg = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "extrato_itens_chave"',
      details: "Key (conta_id, chave)=(c1, 2026-12-20|-750|tarifa teste|1) already exists.",
    };
    expect(erroSemDados(pg)).toBe('23505 duplicate key value violates unique constraint "extrato_itens_chave"');
    expect(erroSemDados({ code: "22P02", message: 'invalid input syntax for type uuid: "PAGTO ENERGIA 12345-6"' })).toBe(
      '22P02 invalid input syntax for type uuid: "…"',
    );
    expect(erroSemDados(new Error("conta 0001234-5 do CPF 52998224725 com 'Mercado'"))).toBe("conta …-5 do CPF … com '…'");
    expect(erroSemDados(null)).toBe("erro sem mensagem");
  });
});

describe("https forçado", () => {
  const csp = (supabaseUrl: string) => cabecalhosSeguranca({ supabaseUrl }).find((c) => c.key === "Content-Security-Policy")!.value;
  it("vale com o Supabase em https e fica de fora só com o Supabase local", () => {
    expect(csp("https://exemplo.supabase.co")).toContain("upgrade-insecure-requests");
    expect(csp("http://127.0.0.1:54321")).not.toContain("upgrade-insecure-requests");
  });
});

describe("servicoDePush", () => {
  it("aceita os serviços dos navegadores", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc:123",
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://web.push.apple.com/Q1",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
    ])
      expect(servicoDePush(ok)).toBe(true);
  });
  it("recusa qualquer outro endereço, inclusive os que imitam", () => {
    for (const ruim of [
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com.mal.com/x",
      "https://fcm.googleapis.com@mal.com/x",
      "https://mal.com/https://fcm.googleapis.com/",
      "https://malpush.apple.com/x",
      "https://169.254.169.254/latest",
      "https://localhost/",
    ])
      expect(servicoDePush(ruim)).toBe(false);
  });
});

describe("erroDoBanco", () => {
  it("só mostra as frases das nossas funções", () => {
    expect(erroDoBanco({ code: "P0001", message: "Limite do plano." }, "x")).toBe("Limite do plano.");
    expect(erroDoBanco({ code: "23514", message: "violates check (12345)" }, "x")).toBe("x");
    expect(erroDoBanco(null, "x")).toBe("x");
  });
});
