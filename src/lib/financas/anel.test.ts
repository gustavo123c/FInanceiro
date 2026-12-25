import { describe, expect, it } from "vitest";
import { arcosDoMes } from "./anel";

const mes = (entradas: number, saidas: number, investido: number) => arcosDoMes({ entradas, saidas, investido, saldo: entradas - saidas - investido });
const fracoes = (a: ReturnType<typeof mes>) => a.partes.map((p) => p.fracao);

describe("arcosDoMes", () => {
  it("divide o que entrou em gastos, investido e o que sobrou", () => {
    const a = mes(200_000, 100_000, 20_000);
    expect(fracoes(a)).toEqual([0.5, 0.1, 0.4]);
    expect(a).toMatchObject({ entrou: 1, falta: 0 });
  });
  it("quando faltou, a volta é o que saiu e nada sobra", () => {
    const a = mes(100_000, 150_000, 50_000);
    expect(fracoes(a)).toEqual([0.75, 0.25, 0]);
    expect(a).toMatchObject({ entrou: 0.5, falta: 100_000 });
  });
  it("sem entradas, tudo o que saiu faltou", () => {
    expect(mes(0, 5_000, 0)).toMatchObject({ entrou: 0, falta: 5_000 });
  });
  it("mês vazio não divide por zero", () => {
    const a = mes(0, 0, 0);
    expect(fracoes(a)).toEqual([0, 0, 0]);
    expect(a).toMatchObject({ entrou: 0, falta: 0 });
  });
  it("estorno maior que o gasto não vira fatia negativa", () => {
    expect(fracoes(mes(10_000, -2_000, 0))).toEqual([0, 0, 1]);
  });
});
