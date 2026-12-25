import { describe, expect, it } from "vitest";
import type { Movimento } from "./tipos";
import { detetiveDeAssinaturas, servicoConhecido } from "./assinaturas";

let n = 0;
const g = (data: string, descricao: string, valor: number): Movimento =>
  ({ id: String(n++), data, descricao, valorCentavos: valor, tipo: "saida" }) as Movimento;
const HOJE = "2026-12-12";

describe("detetive de assinaturas", () => {
  const movs = [
    g("2026-10-05", "Netflix", 3990),
    g("2026-11-05", "Netflix", 3990),
    g("2026-12-05", "NETFLIX", 4490),
    g("2026-11-10", "Spotify", 2190),
    g("2026-12-10", "Spotify", 2190),
    g("2026-12-02", "Deezer", 2490),
    // Mercado: várias vezes por mês, não é assinatura
    g("2026-11-03", "Mercado", 8000),
    g("2026-11-15", "Mercado", 12000),
    g("2026-12-03", "Mercado", 9000),
    g("2026-12-09", "Mercado", 7000),
    // Aluguel: conta fixa sem ser serviço conhecido
    g("2026-10-01", "Aluguel", 120000),
    g("2026-11-01", "Aluguel", 120000),
    g("2026-12-01", "Aluguel", 120000),
  ];
  const d = detetiveDeAssinaturas(movs, [{ descricao: "Academia", tipo: "saida", valorCentavos: 9000, frequencia: "mensal", ativa: true }], HOJE);

  it("acha as contas que se repetem e ignora compras frequentes", () => {
    expect(d.assinaturas.map((a) => a.descricao)).toEqual(["Aluguel", "Academia", "NETFLIX", "Deezer", "Spotify"]);
    expect(d.totalMensal).toBe(120000 + 9000 + 4490 + 2490 + 2190);
  });

  it("avisa aumento de preço", () => {
    expect(d.aumentos).toEqual([{ descricao: "NETFLIX", de: 3990, para: 4490, data: "2026-12-05" }]);
  });

  it("junta serviços do mesmo tipo", () => {
    expect(d.parecidas).toEqual([{ grupo: "música", nomes: ["Deezer", "Spotify"], totalMensal: 4680 }]);
  });

  it("cancelada (sem cobrança há mais de 45 dias) não soma mais", () => {
    const l = ["2026-07-05", "2026-08-05", "2026-09-05"].map((data) => g(data, "Academia Velha", 9000));
    expect(detetiveDeAssinaturas(l, [], HOJE)).toMatchObject({ assinaturas: [], totalMensal: 0 });
  });

  it("cobrança que cai no dia 30 ou no dia 1 continua sendo a mesma conta", () => {
    const l = [g("2026-10-01", "Plano Exemplo", 5000), g("2026-10-30", "Plano Exemplo", 5000), g("2026-12-01", "Plano Exemplo", 5000)];
    expect(detetiveDeAssinaturas(l, [], HOJE).totalMensal).toBe(5000);
  });

  it("reconhece nomes de serviços", () => {
    expect(servicoConhecido("PAG*Spotify BR")?.nome).toBe("Spotify");
    expect(servicoConhecido("Padaria")).toBeNull();
  });
});
