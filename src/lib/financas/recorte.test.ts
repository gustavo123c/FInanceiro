import { describe, expect, it } from "vitest";
import { assunto, limpar } from "./assistente-assunto";
import { calcularResumo, resultadoPorGrupo } from "./calculos";
import { CAMPOS_GERENCIAIS, NENHUM, lerRecorte, noRecorte, paramsDoRecorte, recorteAtivo } from "./recorte";
import type { Movimento } from "./tipos";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("recorte", () => {
  it("lê só ids válidos do endereço e volta igual", () => {
    const r = lerRecorte({ empreendimento: A, centro: NENHUM, conta: "1 or 1=1", mes: "2026-12" });
    expect(r).toEqual({ titular: null, empreendimento: A, centro: NENHUM, conta: null, categoria: null });
    // Titular e categoria só valem onde a tela pede.
    expect(lerRecorte({ titular: A, categoria: B }).titular).toBeNull();
    expect(lerRecorte({ titular: A, categoria: B }, CAMPOS_GERENCIAIS)).toMatchObject({ titular: A, categoria: B });
    expect(paramsDoRecorte(r)).toBe(`empreendimento=${A}&centro=${NENHUM}`);
    expect(recorteAtivo(lerRecorte({ empreendimento: [A, B] }))).toBe(false);
  });
  it("combina os filtros e sabe achar quem está sem", () => {
    const t = { empreendimentoId: A, centroCustoId: null, contaId: B };
    expect(noRecorte(t, lerRecorte({}))).toBe(true);
    expect(noRecorte(t, lerRecorte({ empreendimento: A, conta: B }))).toBe(true);
    expect(noRecorte(t, lerRecorte({ empreendimento: B }))).toBe(false);
    expect(noRecorte(t, lerRecorte({ empreendimento: NENHUM }))).toBe(false);
    expect(noRecorte(t, lerRecorte({ centro: NENHUM }))).toBe(true);
  });
});

describe("resultado por grupo", () => {
  const m = (id: string, tipo: Movimento["tipo"], valorCentavos: number, empreendimento: string | null, extra: Partial<Movimento> = {}): Movimento => ({
    id,
    tipo,
    valorCentavos,
    data: "2026-12-05",
    descricao: id,
    empreendimento,
    ...extra,
  });
  const movs = [
    m("venda", "entrada", 100_000, "Vila Nova"),
    m("cimento", "saida", 30_000, "Vila Nova"),
    m("devolucao", "entrada", 5_000, "Vila Nova", { reembolsoDeId: "cimento" }),
    m("terreno", "investimento", 200_000, "Central"),
    m("luz", "saida", 900_000, null),
    m("fatura", "saida", 70_000, "Norte", { ehPagamentoFatura: true }),
    m("ted", "transferencia", 10_000, "Norte"),
  ];
  const g = resultadoPorGrupo(movs, (x) => x.empreendimento ?? null, "por_compra");

  it("soma cada grupo, põe quem está sem grupo no fim e ignora o que não conta", () => {
    expect(g.map((x) => [x.id, x.entradas, x.saidas, x.investido, x.saldo])).toEqual([
      ["Central", 0, 0, 200_000, -200_000],
      ["Vila Nova", 100_000, 25_000, 0, 75_000],
      [null, 0, 900_000, 0, -900_000],
    ]);
  });
  it("a soma dos grupos bate com o resumo geral", () => {
    const total = calcularResumo(movs, "por_compra");
    expect(g.reduce((s, x) => s + x.saldo, 0)).toBe(total.saldo);
    expect(g.reduce((s, x) => s + x.saidas, 0)).toBe(total.saidas);
  });
  it("o Pergunte reconhece o nome do empreendimento", () => {
    const a = assunto(limpar("Quanto gastei com Vila Nova?"), movs);
    expect(a?.nome).toBe("Vila Nova");
    expect(movs.filter(a!.filtro).map((x) => x.id)).toEqual(["venda", "cimento", "devolucao"]);
  });
});
