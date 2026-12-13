import { describe, expect, it } from "vitest";
import type { Movimento } from "./tipos";
import { montarRetrospectivaAno } from "./retrospectiva-ano";

const m = (id: string, tipo: Movimento["tipo"], valor: number, data: string, descricao: string, categoria?: string): Movimento => ({
  id,
  tipo,
  valorCentavos: valor,
  data,
  descricao,
  categoria: categoria ?? null,
});

describe("retrospectiva do ano", () => {
  const movs: Movimento[] = [
    m("1", "entrada", 500000, "2026-01-05", "Salário"),
    m("2", "saida", 120000, "2026-01-10", "Aluguel", "Moradia"),
    m("3", "saida", 3000, "2026-01-11", "Padaria", "Alimentação"),
    m("4", "entrada", 500000, "2026-03-05", "Salário"),
    m("5", "saida", 300000, "2026-03-20", "Notebook", "Compras"),
    m("6", "saida", 3000, "2026-03-21", "Padaria", "Alimentação"),
    m("7", "saida", 3000, "2026-03-22", "Padaria", "Alimentação"),
    m("8", "saida", 9999, "2025-12-31", "Fora do ano", "Outros"),
  ];
  const r = montarRetrospectivaAno(movs, 2026, "2026-03", "por_compra")!;

  it("soma só o ano e monta os meses até o mês de corte", () => {
    expect(r.lancamentos).toBe(7);
    expect(r.entradas).toBe(1000000);
    expect(r.gastos).toBe(429000);
    expect(r.meses.map((x) => x.mes)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(r.meses[1].temDados).toBe(false);
  });
  it("destaques", () => {
    expect(r.mesMaisCaro?.mes).toBe("2026-03");
    expect(r.mesQueMaisSobrou?.mes).toBe("2026-01");
    expect(r.categorias[0]).toMatchObject({ nome: "Compras", total: 300000 });
    expect(r.maiorGasto?.descricao).toBe("Notebook");
    expect(r.lugar).toEqual({ nome: "Padaria", vezes: 3, total: 9000 });
  });
  it("dias sem gastar contam só meses usados, e o mês atual só até o último lançamento", () => {
    // janeiro: 31 dias, gastos em 2 → 29; março (corte): até o dia 22, gastos em 3 → 19
    expect(r.diasContados).toBe(31 + 22);
    expect(r.diasSemGastar).toBe(29 + 19);
  });
  it("ano sem nada", () => {
    expect(montarRetrospectivaAno(movs, 2024, "2024-12", "por_compra")).toBeNull();
  });
});
