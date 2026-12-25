import { describe, expect, it } from "vitest";
import { deslocarMes, intervaloAnterior, intervaloDoPeriodo, mesSelecionado, rotuloDiaLongo, rotuloMes } from "./periodo";
import { paraCSV } from "../exportar";
import type { TransacaoVista } from "../tipos-app";

describe("mês selecionado e períodos", () => {
  it("usa o mês da URL só se for válido", () => {
    expect(mesSelecionado("2026-11", "2026-12-08")).toBe("2026-11");
    expect(mesSelecionado("2026-13", "2026-12-08")).toBe("2026-12");
    expect(mesSelecionado(undefined, "2026-12-08")).toBe("2026-12");
  });

  it("anda entre meses atravessando o ano", () => {
    expect(deslocarMes("2026-12", 1)).toBe("2027-01");
    expect(deslocarMes("2026-01", -1)).toBe("2025-12");
  });

  it("escreve datas em pt-BR", () => {
    expect(rotuloMes("2026-12")).toBe("Dezembro 2026");
    expect(rotuloDiaLongo("2026-12-06", "2026-12-08")).toBe("Domingo, 6 de dez.");
    expect(rotuloDiaLongo("2026-12-07", "2026-12-08")).toBe("Ontem");
    expect(rotuloDiaLongo("2026-12-08", "2026-12-08")).toBe("Hoje");
  });

  it("calcula 3 meses e o período anterior do mesmo tamanho", () => {
    const i = intervaloDoPeriodo("3m", "2026-12");
    expect(i).toEqual({ inicio: "2026-10-01", fim: "2026-12-31", meses: ["2026-10", "2026-11", "2026-12"] });
    expect(intervaloAnterior(i).inicio).toBe("2026-07-01");
    expect(intervaloAnterior(i).fim).toBe("2026-09-30");
  });
});

describe("exportação CSV", () => {
  it("gera CSV que o Excel em português abre (ponto e vírgula, vírgula decimal, gasto negativo)", () => {
    const t = {
      id: "1",
      tipo: "saida",
      valorCentavos: 2450,
      data: "2026-12-03",
      hora: null,
      descricao: 'Uber; "centro"',
      categoria: "Transporte",
      pessoa: null,
      contaNome: "Conta principal",
      observacao: null,
    } as unknown as TransacaoVista;
    const csv = paraCSV([t]);
    expect(csv.startsWith("﻿Data;Hora;Descrição")).toBe(true);
    expect(csv).toContain('03/12/2026;;"Uber; ""centro""";Gasto;Transporte;;Conta principal;;;;-24,50;');
  });
});

describe("comparação de um período em andamento", () => {
  const anterior = (i: Parameters<typeof intervaloAnterior>[0], hoje: string) => {
    const { inicio, fim, ate } = intervaloAnterior(i, hoje);
    return [inicio, fim, ate];
  };
  it("vai só até o mesmo dia do mês anterior, e 31 vira o último dia", () => {
    expect(anterior(intervaloDoPeriodo("mes", "2026-12"), "2026-12-05")).toEqual(["2026-11-01", "2026-11-05", "2026-11-05"]);
    expect(anterior(intervaloDoPeriodo("mes", "2027-03"), "2027-03-30")).toEqual(["2027-02-01", "2027-02-28", "2027-02-28"]);
  });
  it("período terminado, ou no último dia, compara inteiro", () => {
    expect(anterior(intervaloDoPeriodo("mes", "2026-11"), "2026-12-05")).toEqual(["2026-10-01", "2026-10-31", null]);
    expect(anterior(intervaloDoPeriodo("mes", "2026-12"), "2026-12-31")).toEqual(["2026-11-01", "2026-11-30", null]);
  });
  it("período livre: a mesma quantidade de dias", () => {
    expect(anterior(intervaloDoPeriodo("personalizado", "2026-12", "2026-12-11", "2026-12-20"), "2026-12-13")).toEqual([
      "2026-12-01",
      "2026-12-03",
      "2026-12-03",
    ]);
  });
});
