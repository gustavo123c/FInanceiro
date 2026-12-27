import { describe, expect, it } from "vitest";
import { rioDoMes } from "./rio";

const mes = (entradas: number, saidas: number, investido: number) => rioDoMes({ entradas, saidas, investido, saldo: entradas - saidas - investido });
const alturas = (r: ReturnType<typeof mes>) => r.bracos.map((b) => [b.chave, b.altura]);

describe("rioDoMes", () => {
  it("divide o que entrou em gastos, investido e o que sobrou", () => {
    const r = mes(200_000, 100_000, 20_000);
    expect(alturas(r)).toEqual([
      ["saidas", 75],
      ["investido", 15],
      ["saldo", 60],
    ]);
    expect(r).toMatchObject({ entrou: 150, faltou: 0, falta: 0 });
  });
  it("quando faltou, o leito é o que saiu e nada sobra", () => {
    const r = mes(100_000, 150_000, 50_000);
    expect(r.bracos.map((b) => b.chave)).toEqual(["saidas", "investido"]);
    expect(r).toMatchObject({ entrou: 75, faltou: 75, falta: 100_000 });
  });
  it("uma falta pequena ainda aparece, e sem entradas tudo faltou", () => {
    expect(mes(100_000, 100_100, 0)).toMatchObject({ faltou: 8, falta: 100 });
    expect(mes(100, 100_000, 0).entrou).toBeGreaterThan(0);
    expect(mes(0, 5_000, 0)).toMatchObject({ entrou: 0, faltou: 150, falta: 5_000 });
  });
  it("só gastos: abre nas maiores categorias, e a soma continua a mesma", () => {
    const cats = [50, 30, 10, 6].map((total, n) => ({ categoria: `C${n}`, total }));
    const abrir = (saidas: number, investido = 0) => rioDoMes({ entradas: 90, saidas, investido, saldo: 90 - saidas - investido }, cats).bracos;
    expect(abrir(100).map((b) => [b.chave, b.valor])).toEqual([
      ["cat:C0", 50],
      ["cat:C1", 30],
      ["cat:C2", 10],
      ["cat:Outros gastos", 10],
    ]);
    expect(abrir(96).map((b) => b.chave)).toEqual(["cat:C0", "cat:C1", "cat:C2", "cat:C3"]);
    expect(abrir(100, 20).map((b) => b.chave)).toEqual(["saidas", "investido"]);
    // Um estorno deixa a soma das categorias maior que o gasto.
    expect(abrir(92).map((b) => b.chave)).toEqual(["saidas"]);
  });
  it("os nomes não encostam, mesmo com valores pequenos", () => {
    const { bracos } = mes(1_000_000, 100, 100);
    for (let i = 1; i < bracos.length; i++) expect(bracos[i].meio - bracos[i - 1].meio).toBeGreaterThanOrEqual(48);
  });
  it("mês vazio não divide por zero, e estorno maior que o gasto não vira braço", () => {
    expect(mes(0, 0, 0)).toEqual({ bracos: [], entrou: 0, faltou: 0, falta: 0, altura: 0 });
    expect(mes(10_000, -2_000, 0).bracos.map((b) => b.chave)).toEqual(["saldo"]);
  });
});
