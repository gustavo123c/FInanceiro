import { describe, expect, it } from "vitest";
import { ocorrenciasNoPeriodo, projetarMes } from "./projecao";

const rec = (descricao: string, valor: number, proximaData: string, tipo = "saida", frequencia: "semanal" | "mensal" | "anual" = "mensal") => ({
  descricao,
  tipo,
  valorCentavos: valor,
  frequencia,
  proximaData,
  ativa: true,
});

describe("contas fixas no período", () => {
  it("expande semanais e mensais e põe as atrasadas em hoje", () => {
    const e = ocorrenciasNoPeriodo(
      [rec("Academia", 2000, "2026-11-28", "saida", "semanal"), rec("Aluguel", 120000, "2026-12-20"), rec("Atrasada", 500, "2026-12-01")],
      "2026-12-12",
      "2026-12-31",
    );
    // A semanal atrasada (28/11, não lançada) conta uma vez hoje, além da de hoje mesmo.
    expect(e.map((x) => `${x.data} ${x.descricao}`)).toEqual([
      "2026-12-12 Academia",
      "2026-12-12 Academia",
      "2026-12-12 Atrasada",
      "2026-12-19 Academia",
      "2026-12-20 Aluguel",
      "2026-12-26 Academia",
    ]);
  });
  it("mensal no dia 31 cai no último dia do mês curto", () => {
    expect(ocorrenciasNoPeriodo([rec("X", 1, "2027-01-31")], "2027-01-31", "2027-02-28").map((x) => x.data)).toEqual(["2027-01-31", "2027-02-28"]);
    expect(ocorrenciasNoPeriodo([rec("X", 1, "2027-01-31")], "2027-02-01", "2027-03-31").map((x) => x.data)).toEqual([
      "2027-02-01",
      "2027-02-28",
      "2027-03-31",
    ]);
  });
  it("ignora inativas e transferências", () => {
    expect(
      ocorrenciasNoPeriodo([{ ...rec("A", 1, "2026-12-15"), ativa: false }, rec("B", 1, "2026-12-15", "transferencia")], "2026-12-12", "2026-12-31"),
    ).toEqual([]);
  });
});

describe("dia 31 cadastrado", () => {
  it("volta a ser 31 depois de fevereiro, mesmo com a próxima data em 28/02", () => {
    const e = ocorrenciasNoPeriodo([{ ...rec("X", 1, "2027-02-28"), dia: 31 }], "2027-02-01", "2027-04-30");
    expect(e.map((x) => x.data)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });
});

describe("projeção do mês", () => {
  const saldoAteDia = Array.from({ length: 10 }, (_, i) => 100000 - (i + 1) * 1000); // dia 10: R$ 900
  it("pode gastar por dia = (saldo + a receber - fixas) / dias que faltam", () => {
    const p = projetarMes({
      mes: "2026-11",
      hoje: "2026-11-10",
      saldoAteDia,
      gastoAindaPrevisto: 20000,
      recorrencias: [rec("Aluguel", 30000, "2026-11-20"), rec("Freela", 10000, "2026-11-25", "entrada")],
    })!;
    expect(p.livre).toBe(90000 + 10000 - 30000);
    expect(p.diasRestantes).toBe(21);
    expect(p.porDia).toBe(Math.floor(70000 / 21));
    // fixas (300) > ritmo previsto (200): nada de variável extra
    expect(p.saldoFinal).toBe(70000);
    expect(p.primeiroNegativo).toBeNull();
  });
  it("aponta o primeiro dia negativo e a conta que causa", () => {
    const p = projetarMes({ mes: "2026-11", hoje: "2026-11-10", saldoAteDia, gastoAindaPrevisto: 0, recorrencias: [rec("Aluguel", 120000, "2026-11-20")] })!;
    expect(p.primeiroNegativo?.dia).toBe(20);
    expect(p.primeiroNegativo?.causa?.descricao).toBe("Aluguel");
    expect(p.porDia).toBe(0);
  });
  it("na primeira semana vale o gasto de costume, e não o ritmo de poucos dias", () => {
    const base = { mes: "2027-01", saldoAteDia: Array(8).fill(100_000), gastoAindaPrevisto: 900_000, gastoHabitual: 1_000 };
    const aluguel = [rec("Aluguel", 30_000, "2027-01-20")];
    expect(projetarMes({ ...base, hoje: "2027-01-01", recorrencias: aluguel })!.saldoFinal).toBe(100_000 - 30_000 - 30 * 1_000);
    expect(projetarMes({ ...base, hoje: "2027-01-08", recorrencias: [] })!.saldoFinal).toBe(-800_000);
  });
  it("só no mês corrente", () => {
    expect(projetarMes({ mes: "2026-10", hoje: "2026-11-10", saldoAteDia, gastoAindaPrevisto: 0, recorrencias: [] })).toBeNull();
  });
});

describe("contas em aberto no quanto posso gastar", () => {
  const conta = (valorCentavos: number, vencimento: string | null, tipo = "saida") => ({ descricao: "x", valorCentavos, tipo, vencimento });
  const mes = (emAberto: ReturnType<typeof conta>[]) =>
    projetarMes({ mes: "2026-12", hoje: "2026-12-30", saldoAteDia: Array(30).fill(100_000), gastoAindaPrevisto: 0, recorrencias: [], emAberto })!;

  it("desconta o que vence até o fim do mês, até o que já venceu", () => {
    const p = mes([conta(20_000, "2026-12-31"), conta(10_000, "2026-12-05"), conta(50_000, "2027-01-02"), conta(7_000, null)]);
    expect(p).toMatchObject({ saldoHoje: 100_000, aPagar: 30_000, aReceber: 0, livre: 70_000, diasRestantes: 2, porDia: 35_000, saldoFinal: 70_000 });
  });

  it("soma o que ainda vai entrar, menos o que está atrasado", () => {
    expect(mes([conta(5_000, "2026-12-31", "entrada"), conta(9_000, "2026-12-01", "entrada")])).toMatchObject({ aReceber: 5_000, livre: 105_000 });
  });
});
