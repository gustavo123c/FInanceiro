import { describe, expect, it } from "vitest";
import { ContadorEmMemoria, ipDoVisitante, JANELA_MS } from "./tentativas";

const cabecalhos = (h: Record<string, string>) => ({ get: (n: string) => h[n] ?? null });

describe("ContadorEmMemoria", () => {
  const par = (aparelho: string, conta = "conta") => [
    { chave: aparelho, limite: 3 },
    { chave: conta, limite: 5 },
  ];

  it("para no limite do aparelho e libera depois de 15 minutos", () => {
    const c = new ContadorEmMemoria();
    for (let i = 0; i < 3; i++) expect(c.tentar(par("a"), 1000)).toBe(0);
    expect(c.tentar(par("a"), 1000)).toBe(JANELA_MS / 1000);
    expect(c.tentar(par("a"), 1000 + JANELA_MS)).toBe(0);
  });

  it("trocar de aparelho não dá tentativas novas contra a mesma conta", () => {
    const c = new ContadorEmMemoria();
    for (let i = 0; i < 5; i++) expect(c.tentar(par(`aparelho${i}`), 1000)).toBe(0);
    expect(c.tentar(par("outro"), 1000)).toBeGreaterThan(0);
    expect(c.tentar(par("outro", "outra conta"), 1000)).toBe(0);
  });

  it("acertar a própria conta não zera os erros do aparelho", () => {
    const c = new ContadorEmMemoria();
    c.tentar(par("a", "vitima"), 1000);
    c.tentar(par("a", "vitima"), 1000);
    c.tentar(par("a", "minha"), 1000);
    c.acertou("a", "minha");
    expect(c.tentar(par("a", "vitima"), 1000)).toBe(0);
    expect(c.tentar(par("a", "vitima"), 1000)).toBeGreaterThan(0);
  });
});

describe("ipDoVisitante", () => {
  const forjado = { "x-forwarded-for": "1.1.1.1, 9.9.9.9", "x-real-ip": "2.2.2.2", "cf-connecting-ip": "9.9.9.9" };
  it("no Render, ignora o que o visitante consegue escrever", () => {
    expect(ipDoVisitante(cabecalhos(forjado), { RENDER: "true" })).toBe("9.9.9.9");
  });
  it("fora do Render usa x-real-ip e, sem ele, x-forwarded-for", () => {
    expect(ipDoVisitante(cabecalhos(forjado), {})).toBe("2.2.2.2");
    expect(ipDoVisitante(cabecalhos({ "x-forwarded-for": "3.3.3.3, 4.4.4.4" }), {})).toBe("3.3.3.3");
    expect(ipDoVisitante(cabecalhos({}), {})).toBe("sem-ip");
  });
});
