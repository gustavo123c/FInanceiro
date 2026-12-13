import { describe, expect, it } from "vitest";
import { dataDaParcela, parcelar } from "./parcelas";

describe("parcelas", () => {
  it("divide o total e espalha mês a mês", () => {
    expect(parcelar(100000, 3, "2026-12-13")).toEqual([
      { numero: 1, valorCentavos: 33334, data: "2026-12-13" },
      { numero: 2, valorCentavos: 33333, data: "2027-01-13" },
      { numero: 3, valorCentavos: 33333, data: "2027-02-13" },
    ]);
  });
  it("dia 31 cai no último dia dos meses curtos", () => {
    expect(dataDaParcela("2027-01-31", 1)).toBe("2027-02-28");
    expect(dataDaParcela("2028-01-31", 1)).toBe("2028-02-29");
    expect(dataDaParcela("2027-01-31", 2)).toBe("2027-03-31");
  });
  it("a soma das parcelas é sempre o total", () => {
    const p = parcelar(99999, 7, "2026-05-10");
    expect(p.reduce((s, x) => s + x.valorCentavos, 0)).toBe(99999);
    expect(p).toHaveLength(7);
  });
});
