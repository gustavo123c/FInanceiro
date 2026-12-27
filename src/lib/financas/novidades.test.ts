import { describe, expect, it } from "vitest";
import { calendarioDoMes } from "./calendario";
import { comprasDoCartao, fechamentoDe, montarCartao, prazoParaPagar, vencimentoDe } from "./cartao";
import { cofrinhoNoTexto, guardadoEm, lerObjetivo, situacaoDoCofrinho, type Cofrinho } from "./cofrinhos";
import { baseDoPlano, corteQueBasta, simularCorte } from "./plano";
import type { Movimento } from "./tipos";

let n = 0;
const mov = (x: Partial<Movimento> & { status?: string }): Movimento & { status?: string } => ({
  id: String(++n),
  tipo: "saida",
  valorCentavos: 1000,
  data: "2026-12-10",
  descricao: "x",
  ...x,
});

describe("fatura do cartão", () => {
  it("a compra no dia do fechamento cai na fatura seguinte", () => {
    expect(fechamentoDe("2026-12-09", 10)).toBe("2026-12-10");
    expect(fechamentoDe("2026-12-10", 10)).toBe("2027-01-10");
    expect(fechamentoDe("2027-02-27", 31)).toBe("2027-02-28");
    expect(vencimentoDe("2026-12-10", 17)).toBe("2026-12-17");
    expect(vencimentoDe("2026-12-28", 5)).toBe("2027-01-05");
    expect(prazoParaPagar("2026-12-10", 10, 17)).toBe(38);
  });
  const compras = comprasDoCartao(
    [
      mov({ formaPagamento: "credito", valorCentavos: 5000, data: "2026-12-05" }),
      mov({ formaPagamento: "credito", valorCentavos: 10000, data: "2026-12-15", descricao: "Tênis (1/3)" }),
      mov({ formaPagamento: "credito", valorCentavos: 10000, data: "2027-01-15", descricao: "Tênis (2/3)" }),
      mov({ formaPagamento: "credito", valorCentavos: 10000, data: "2027-02-15", descricao: "Tênis (3/3)" }),
      mov({ contaId: "cartao", valorCentavos: 2000, data: "2026-12-20" }),
      mov({ contaId: "cartao", tipo: "entrada", valorCentavos: 500, data: "2026-12-21" }),
      mov({ contaId: "cartao", tipo: "transferencia", valorCentavos: 90000 }),
      mov({ formaPagamento: "credito", ehPagamentoFatura: true, valorCentavos: 90000 }),
      mov({ formaPagamento: "pix", valorCentavos: 7000 }),
    ],
    new Set(["cartao"]),
  );
  it("separa aberta, fechada e as próximas", () => {
    const c = montarCartao({ compras, fechamento: 10, vencimento: 17, hoje: "2026-12-16" });
    expect(c.aberta).toMatchObject({ fecha: "2027-01-10", vence: "2027-01-17", total: 11500, parcelado: 10000 });
    expect(c.fechada).toMatchObject({ vence: "2026-12-17", total: 5000 });
    expect(c.proximas.map((f) => [f.fecha, f.total])).toEqual([
      ["2027-02-10", 10000],
      ["2027-03-10", 10000],
    ]);
    expect([c.comprometido, c.melhorDia]).toEqual([20000, "2027-01-10"]);
  });
  it("depois do vencimento a fechada some; sem o dia, vale o mês", () => {
    expect(montarCartao({ compras, fechamento: 10, vencimento: 17, hoje: "2026-12-18" }).fechada).toBeNull();
    const c = montarCartao({ compras, fechamento: null, vencimento: null, hoje: "2026-12-16" });
    expect([c.porMes, c.aberta.total, c.melhorDia]).toEqual([true, 16500, null]);
  });
});

describe("cofrinhos", () => {
  const hoje = "2026-12-27";
  it("lê o objetivo escrito", () => {
    const casos: [string, string, number | null, string | null][] = [
      ["viagem, R$ 2.000 até julho", "Viagem", 200000, "2027-07-31"],
      ["quero juntar 1,5 mil para um notebook em 6 meses", "Notebook", 150000, "2027-06-30"],
      ["reserva 5000", "Reserva", 500000, null],
      ["Presente da Bia 300 até 15/03", "Presente da Bia", 30000, "2027-03-15"],
      ["carro 20 mil até dezembro de 2028", "Carro", 2000000, "2028-12-31"],
      ["festa até 31/02", "Festa Até 31/02", null, null],
    ];
    for (const [frase, nome, valorCentavos, prazo] of casos) expect(lerObjetivo(frase, hoje), frase).toEqual({ nome, valorCentavos, prazo });
  });
  const c: Cofrinho = { id: "a", nome: "Viagem", objetivoCentavos: 200000, inicialCentavos: 20000, prazo: "2027-07-31", criadoEm: hoje };
  it("soma o que entrou e tira o que saiu", () => {
    const m = (tipo: string, valorCentavos: number, cofrinhoId = "a") => ({ tipo, valorCentavos, cofrinhoId });
    expect(guardadoEm(c, [m("investimento", 5000), m("entrada", 1000), m("investimento", 9999, "b"), m("saida", 700)])).toBe(24000);
  });
  it("quanto por mês e se está no ritmo", () => {
    expect(situacaoDoCofrinho(c, 20000, hoje)).toMatchObject({ falta: 180000, meses: 7, porMes: 25715, ritmo: "no-ritmo" });
    expect(situacaoDoCofrinho(c, 30000, "2027-04-14")).toMatchObject({ ritmo: "atrasado", atraso: 80000 });
    expect(situacaoDoCofrinho(c, 200000, hoje).ritmo).toBe("completo");
    expect(situacaoDoCofrinho({ ...c, prazo: null }, 0, hoje)).toMatchObject({ ritmo: "sem-prazo", porMes: null });
    expect(situacaoDoCofrinho(c, 0, "2027-08-01").ritmo).toBe("prazo-passou");
  });
  it("acha o cofrinho citado, sem chutar entre dois", () => {
    const lista = [{ nome: "Viagem" }, { nome: "Viagem da Ana" }, { nome: "Carro" }];
    expect(cofrinhoNoTexto("guardei 50 pro carro", lista)?.nome).toBe("Carro");
    expect(cofrinhoNoTexto("viagem da ana", lista)).toBeNull();
    expect(cofrinhoNoTexto("investimento", lista)).toBeNull();
  });
});

describe("calendário do dinheiro", () => {
  const rec = { descricao: "Internet", tipo: "saida", valorCentavos: 10000, frequencia: "mensal" as const, proximaData: "2026-12-20", dia: 20, ativa: true };
  const base = {
    hoje: "2026-12-15",
    modo: "por_compra" as const,
    recorrencias: [rec],
    emAberto: [
      { descricao: "Luz", valorCentavos: 5000, tipo: "saida", vencimento: "2026-12-10" },
      { descricao: "Cliente", valorCentavos: 8000, tipo: "entrada", vencimento: "2026-12-28" },
    ],
  };
  const movs = [mov({ tipo: "entrada", valorCentavos: 30000, data: "2026-12-05" }), mov({ valorCentavos: 12000, data: "2026-12-15" })];
  it("junta o que aconteceu com o que falta", () => {
    const c = calendarioDoMes({ ...base, mes: "2026-12", movs });
    const sobra = (d: number) => c.dias[d - 1].sobra;
    expect([c.vazios, c.dias.length]).toEqual([2, 31]);
    // A conta vencida no dia 10 pesa hoje.
    expect([sobra(5), sobra(14), sobra(15), sobra(20), sobra(31)]).toEqual([30000, 30000, 13000, 3000, 11000]);
    expect(c.pior?.data).toBe("2026-12-20");
    expect(c.dias[14].itens.map((i) => i.feito)).toEqual([true, false]);
  });
  it("mês que vem só tem o que é dele; mês passado só o que aconteceu", () => {
    const jan = calendarioDoMes({ ...base, mes: "2027-01", movs: [] });
    expect(jan.dias.filter((d) => d.itens.length).map((d) => d.data)).toEqual(["2027-01-20"]);
    const nov = calendarioDoMes({ ...base, mes: "2026-11", movs: [] });
    expect([nov.pior, nov.dias.some((d) => d.itens.length)]).toEqual([null, false]);
  });
});

describe("plano para sair do vermelho", () => {
  const hoje = "2026-12-30";
  const movs = [
    mov({ tipo: "entrada", valorCentavos: 300000, data: "2026-12-01" }),
    mov({ valorCentavos: 150000, data: "2026-12-05", categoria: "Casa" }),
    mov({ valorCentavos: 120000, data: "2026-12-10", categoria: "Lazer" }),
    mov({ valorCentavos: 60000, data: "2026-12-20", categoria: "Alimentação" }),
    mov({ valorCentavos: 999999, data: "2026-12-21", categoria: "Lazer", status: "pendente" }),
  ];
  const b = baseDoPlano(movs, [], hoje, "por_compra")!;
  it("separa o que dá para cortar", () => {
    expect([b.dias, b.rendaPorDia, b.fixoPorDia, b.cortavelPorDia]).toEqual([30, 10000, 5000, 6000]);
    expect(b.cortaveis.map((c) => c.categoria)).toEqual(["Lazer", "Alimentação"]);
  });
  it("diz quando o saldo volta", () => {
    expect(simularCorte(b, -30000, 0, hoje).volta).toBeNull();
    // Corte de 30%: sobra 100 − 50 − 42 = 8 por dia; 300 ÷ 8 = 37,5
    expect(simularCorte(b, -30000, 0.3, hoje)).toMatchObject({ porSemana: 29400, volta: "2027-02-06" });
    expect(corteQueBasta(b, -30000, hoje)).toBe(30);
    expect(corteQueBasta(b, -99999999, hoje)).toBeNull();
  });
  it("sem uma semana de lançamentos, não arrisca", () => {
    expect(baseDoPlano([mov({ data: "2026-12-28" })], [], hoje, "por_compra")).toBeNull();
    expect(baseDoPlano([], [], hoje, "por_compra")).toBeNull();
  });
});
