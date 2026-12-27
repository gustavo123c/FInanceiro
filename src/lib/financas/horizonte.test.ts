import { describe, expect, it } from "vitest";
import { gastoDoDiaADia } from "./gasto-habitual";
import { comCompra, montarHorizonte, pontoMaisBaixo } from "./horizonte";

const base = { hoje: "2027-01-20", dias: 30, saldo: 100_000, emAberto: [], recorrencias: [], gastoPorDia: 0 };
const aluguel = { descricao: "Aluguel", tipo: "saida", valorCentavos: 80_000, frequencia: "mensal" as const, proximaData: "2027-01-31", dia: 31, ativa: true };

describe("horizonte", () => {
  it("vai de hoje ao último dia e desconta a média a partir de amanhã", () => {
    const d = montarHorizonte({ ...base, gastoPorDia: 1_000 });
    expect(d).toHaveLength(31);
    expect(d[0]).toMatchObject({ data: "2027-01-20", saldo: 100_000 });
    expect(d[30]).toMatchObject({ data: "2027-02-19", saldo: 70_000 });
  });

  it("põe cada conta no dia dela: vencida hoje, sem vencimento de fora, transferência não mexe", () => {
    const conta = (vencimento: string | null, tipo = "saida") => ({ descricao: "x", valorCentavos: 10_000, tipo, vencimento });
    const d = montarHorizonte({
      ...base,
      emAberto: [conta("2027-01-02"), conta(null), conta("2027-01-25", "entrada"), conta("2027-01-22", "transferencia"), conta("2027-05-01")],
    });
    expect(d[0].saldo).toBe(90_000);
    expect(d[5].saldo).toBe(100_000);
    expect(d[30].saldo).toBe(100_000);
  });

  it("a receber vencida não conta como dinheiro certo", () => {
    const d = montarHorizonte({ ...base, emAberto: [{ descricao: "x", valorCentavos: 10_000, tipo: "entrada", vencimento: "2027-01-10" }] });
    expect(d[30].saldo).toBe(100_000);
  });

  it("acha o dia mais apertado e o primeiro negativo", () => {
    const d = montarHorizonte({ ...base, recorrencias: [aluguel], gastoPorDia: 2_000 });
    const { menor, negativo } = pontoMaisBaixo(d);
    expect(negativo?.data).toBe("2027-01-31"); // 100.000 − 11 dias × 2.000 − 80.000
    expect(menor.data).toBe("2027-02-19");
    expect(pontoMaisBaixo(montarHorizonte(base)).negativo).toBeNull();
  });

  it("e se: só as parcelas que caem no período pesam, e a soma fecha com o total", () => {
    const d = montarHorizonte(base);
    const parcelado = comCompra(d, 30_001, 3);
    expect(parcelado[0].saldo).toBe(100_000 - 10_001);
    expect(parcelado[30].saldo).toBe(100_000 - 10_001); // a segunda é em 20/02
    expect(comCompra(d, 30_001, 1)[30].saldo).toBe(69_999);
    expect(comCompra(d, 0, 1)).toBe(d);
    expect(comCompra(montarHorizonte({ ...base, dias: 90 }), 30_001, 3)[90].saldo).toBe(69_999);
  });

  it("gasto do dia a dia não conta de novo o que já tem dia certo", () => {
    const g = (descricao: string, valorCentavos: number, vencimento: string | null = null) => ({ descricao, valorCentavos, tipo: "saida", vencimento });
    expect(gastoDoDiaADia([g("Mercado", 9_000), g("ALUGUEL", 80_000), g("Boleto", 5_000, "2027-01-10")], [aluguel], 30)).toBe(300);
    expect(gastoDoDiaADia([g("Mercado", 9_000)], [], 5)).toBe(0);
  });
});
