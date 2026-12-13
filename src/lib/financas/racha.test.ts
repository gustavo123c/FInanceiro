import { describe, expect, it } from "vitest";
import { dividirIgual, partesDoRacha } from "./racha";

describe("racha", () => {
  it("divide sem perder centavos", () => {
    expect(dividirIgual(1000, 3)).toEqual([334, 333, 333]);
    expect(dividirIgual(1000, 3).reduce((a, b) => a + b)).toBe(1000);
    expect(dividirIgual(0, 3)).toEqual([]);
  });
  it("você fica com o centavo que sobra", () => {
    expect(partesDoRacha(1000, ["Malu", "Zeca"], true)).toEqual([
      { pessoa: "Malu", valorCentavos: 333 },
      { pessoa: "Zeca", valorCentavos: 333 },
    ]);
  });
  it("sem você, tudo vai para os outros", () => {
    expect(partesDoRacha(5000, ["Malu", " ", "Zeca"], false)).toEqual([
      { pessoa: "Malu", valorCentavos: 2500 },
      { pessoa: "Zeca", valorCentavos: 2500 },
    ]);
  });
});
