import { describe, expect, it } from "vitest";
import { comprasDoCartao, montarCartao } from "./cartao";
import { ALTURA_DOS_FIOS, fiosDoCartao } from "./fios";
import type { Movimento } from "./tipos";

const compra = (data: string, descricao: string, valorCentavos: number): Movimento => ({
  id: `${descricao}${data}`,
  tipo: "saida",
  data,
  descricao,
  valorCentavos,
  formaPagamento: "credito",
});
const cartao = (movs: Movimento[]) => montarCartao({ compras: comprasDoCartao(movs, new Set()), fechamento: 3, vencimento: 10, hoje: "2026-12-27" });
const parcelas = (nome: string, valor: number, n: number) =>
  Array.from({ length: n }, (_, i) => compra(`${i ? 2027 : 2026}-${String(i ? i : 12).padStart(2, "0")}-20`, `${nome} (${i + 1}/${n})`, valor));

describe("fios do cartão", () => {
  it("sem parcela para a frente, não há o que desenhar", () => {
    expect(fiosDoCartao(cartao([compra("2026-12-20", "Mercado", 5000)]))).toBeNull();
  });
  it("cada compra vira um fio, e o que acaba depois fica por cima", () => {
    const f = fiosDoCartao(
      cartao([...parcelas("Curso", 12000, 2), ...parcelas("Tênis", 7500, 4), compra("2026-12-12", "Fone", 9000), compra("2026-12-13", "Lanche", 3000)]),
    )!;
    expect(f.meses.map((m) => [m.fecha, m.total])).toEqual([
      ["2027-01-03", 31500],
      ["2027-02-03", 19500],
      ["2027-03-03", 7500],
      ["2027-04-03", 7500],
    ]);
    expect(f.fios.map((x) => [x.nome, x.de, x.ate, x.valores])).toEqual([
      ["Tênis", 0, 3, [7500, 7500, 7500, 7500]],
      ["Curso", 0, 1, [12000, 12000, 0, 0]],
      ["Só nesta fatura", 0, 0, [12000, 0, 0, 0]],
    ]);
    expect(f.depois).toBe(0);
  });
  it("mostra seis meses, junta as parcelas menores e não perde nenhum valor", () => {
    const f = fiosDoCartao(cartao([...parcelas("A", 5000, 10), ...["B", "C", "D", "E", "F", "G"].flatMap((n, i) => parcelas(n, 1000 + i, 3))]))!;
    expect(f.meses).toHaveLength(6);
    expect(f.depois).toBe(4 * 5000);
    expect(f.fios).toHaveLength(5);
    expect(f.fios.some((x) => x.nome === "Outras parcelas")).toBe(true);
    f.meses.forEach((m, i) => expect(f.fios.reduce((s, x) => s + x.valores[i], 0)).toBe(m.total));
    expect(f.fios.every((x) => !/NaN|undefined/.test(x.desenho))).toBe(true);
  });
  it("cabe na altura mesmo com fios bem finos", () => {
    const f = fiosDoCartao(cartao([...parcelas("Grande", 900000, 2), ...parcelas("Fino", 100, 2)]))!;
    const alturas = f.fios.flatMap((x) => [...x.desenho.replace(/a[^HZ]*/g, "").matchAll(/[MC ][\d.]+,(-?[\d.]+)/g)].map((m) => Number(m[1])));
    expect(Math.min(...alturas)).toBeGreaterThanOrEqual(-5);
    expect(Math.max(...alturas)).toBeLessThanOrEqual(ALTURA_DOS_FIOS);
  });
});
