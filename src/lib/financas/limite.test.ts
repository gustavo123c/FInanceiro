import { describe, expect, it } from "vitest";
import { avisoDoLimite } from "./limite";

const lanche = { categoria: "Lanches", limite: 40000 };
const texto = (antes: number, gasto: number) => avisoDoLimite({ ...lanche, antes, gasto })?.replace(/ /g, " ") ?? null;

describe("limite na hora de lançar", () => {
  it("fica quieto longe do limite e entre os 80% e o fim", () => {
    expect(texto(0, 5000)).toBeNull();
    expect(texto(33000, 1000)).toBeNull();
  });
  it("avisa ao chegar a 80%", () => {
    expect(texto(30000, 2500)).toBe("Já usou 81% do limite de Lanches. Restam R$ 75,00 este mês");
    expect(texto(30000, 10000)).toBe("Já usou 100% do limite de Lanches. Não resta nada este mês");
  });
  it("avisa ao passar e continua dizendo quanto passou", () => {
    expect(texto(39000, 2000)).toBe("Passou do limite de Lanches: R$ 410,00 de R$ 400,00");
    expect(texto(41000, 1000)).toBe("Lanches já está R$ 20,00 acima do limite do mês");
  });
});
