import { describe, expect, it } from "vitest";
import type { ContaComSaldo, TransacaoVista } from "@/lib/tipos-app";
import { tabelaCSV } from "../exportar";
import { csvDoRelatorio } from "../relatorios-csv";
import {
  agrupar,
  classificar,
  contasDeCaixa,
  contasDoFiltro,
  faixasDoPeriodo,
  fluxoDeCaixa,
  folegoDoCaixa,
  noPeriodo,
  passaNoFiltro,
  resumoGerencial,
  situacaoDe,
  type LinhaGerencial,
} from "./gerencial";
import { NENHUM, type Recorte } from "./recorte";

const HOJE = "2026-12-15";
let n = 0;
const t = (p: Partial<TransacaoVista>): TransacaoVista =>
  ({
    id: `t${++n}`,
    tipo: "saida",
    valorCentavos: 1000,
    data: HOJE,
    vencimento: null,
    status: "pago",
    descricao: "Teste",
    categoriaId: null,
    categoria: null,
    centroCustoId: null,
    empreendimentoId: null,
    contaId: "pj",
    contaDestinoId: null,
    reembolsoDeId: null,
    ehPagamentoFatura: false,
    formaPagamento: null,
    criadoEm: "",
    ...p,
  }) as TransacaoVista;
const semFiltro: Recorte = { titular: null, empreendimento: null, centro: null, conta: null, categoria: null };
const contas = [
  { id: "pj", tipo: "corrente", titularId: "empresa" },
  { id: "caixa", tipo: "carteira", titularId: "empresa" },
  { id: "pf", tipo: "corrente", titularId: "marina" },
  { id: "cartao", tipo: "cartao", titularId: "empresa" },
  { id: "cdb", tipo: "investimento", titularId: null },
] as ContaComSaldo[];
const linhas = (ts: TransacaoVista[]) => ts.map((x) => classificar(x, "por_compra", HOJE)).filter((l): l is LinhaGerencial => !!l);

describe("situação", () => {
  it("vem do status e do vencimento", () => {
    expect(situacaoDe(t({ status: "pendente", vencimento: "2026-12-14" }), HOJE)).toBe("vencida");
    expect(situacaoDe(t({ status: "aprovado", vencimento: HOJE }), HOJE)).toBe("aberta");
    expect(situacaoDe(t({ status: "pendente", vencimento: null, data: null }), HOJE)).toBe("aberta");
    expect(situacaoDe(t({ status: "pago", vencimento: "2026-12-01" }), HOJE)).toBe("paga");
    expect(situacaoDe(t({ status: "cancelado", vencimento: "2026-12-01" }), HOJE)).toBe("cancelada");
  });
});

describe("realizado e previsto", () => {
  const ts = [
    t({ tipo: "entrada", valorCentavos: 50000 }),
    t({ valorCentavos: 12345, categoriaId: "a", categoria: "Aluguel" }),
    t({ valorCentavos: 20000, status: "pendente", data: "2026-12-20", vencimento: "2026-12-20", categoriaId: "a", categoria: "Aluguel" }),
    t({ valorCentavos: 3000, status: "pendente", data: "2026-12-05", vencimento: "2026-12-05" }),
    t({ tipo: "entrada", valorCentavos: 2345, reembolsoDeId: "x", categoriaId: "a", categoria: "Aluguel" }),
    t({ tipo: "entrada", valorCentavos: 7000, status: "aprovado", vencimento: "2026-12-28" }),
    t({ valorCentavos: 999, data: "2026-12-30" }), // parcela já marcada como paga, com data futura
    t({ valorCentavos: 88888, status: "cancelado" }),
    t({ valorCentavos: 88888, status: "pendente", data: null }),
    t({ tipo: "transferencia", valorCentavos: 4000, contaDestinoId: "caixa" }),
    t({ tipo: "investimento", valorCentavos: 6000, contaDestinoId: "cdb" }),
  ];
  const r = resumoGerencial(linhas(ts), HOJE);

  it("separa pago de previsto e ignora cancelado, sem data e transferência", () => {
    expect(r.receitas).toEqual({ realizado: 50000, previsto: 7000 });
    expect(r.despesas).toEqual({ realizado: 12345 - 2345, previsto: 20000 + 3000 + 999 });
    expect(r.resultado).toEqual({ realizado: 40000, previsto: 7000 - 23999 });
    expect(r.investimentos.realizado).toBe(6000);
  });
  it("conta vencidas e a vencer", () => {
    expect(r.pagarVencidas).toEqual({ quantidade: 1, total: 3000 });
    expect(r.pagarAVencer).toEqual({ quantidade: 1, total: 20000 });
    expect(r.receberAVencer).toEqual({ quantidade: 1, total: 7000 });
  });
  it("a soma por categoria é igual ao resumo", () => {
    const g = agrupar(linhas(ts), "categoria");
    const soma = (f: (x: (typeof g)[number]) => number) => g.reduce((s, x) => s + f(x), 0);
    expect(soma((x) => x.despesas.realizado)).toBe(r.despesas.realizado);
    expect(soma((x) => x.despesas.previsto)).toBe(r.despesas.previsto);
    expect(soma((x) => x.receitas.realizado + x.receitas.previsto)).toBe(57000);
    expect(g.at(-1)!.nome).toBe("Sem categoria");
  });
  it("o pagamento da fatura só é despesa no modo fatura", () => {
    const fatura = t({ ehPagamentoFatura: true, valorCentavos: 100 });
    expect(classificar(fatura, "por_compra", HOJE)!.natureza).toBe("fatura");
    expect(classificar(fatura, "so_fatura", HOJE)!.natureza).toBe("despesa");
  });
});

describe("filtros", () => {
  it("titular vale pela conta", () => {
    expect([...contasDoFiltro(contas, { ...semFiltro, titular: "empresa" })!]).toEqual(["pj", "caixa", "cartao"]);
    expect([...contasDoFiltro(contas, { ...semFiltro, titular: NENHUM })!]).toEqual(["cdb"]);
    expect(contasDoFiltro(contas, semFiltro)).toBeNull();
    const pf = contasDoFiltro(contas, { ...semFiltro, titular: "marina" });
    expect(passaNoFiltro(t({ contaId: "pf" }), semFiltro, pf)).toBe(true);
    expect(passaNoFiltro(t({ contaId: "pj" }), semFiltro, pf)).toBe(false);
    expect(passaNoFiltro(t({ tipo: "transferencia", contaId: "pj", contaDestinoId: "pf" }), semFiltro, pf)).toBe(true);
    expect(passaNoFiltro(t({ contaId: null }), semFiltro, pf)).toBe(false);
  });
  it("caixa é corrente e carteira, ou a conta escolhida", () => {
    expect([...contasDeCaixa(contas, semFiltro)]).toEqual(["pj", "caixa", "pf"]);
    expect([...contasDeCaixa(contas, { ...semFiltro, titular: "empresa" })]).toEqual(["pj", "caixa"]);
    expect([...contasDeCaixa(contas, { ...semFiltro, conta: "cdb" })]).toEqual(["cdb"]);
  });
});

describe("fluxo de caixa", () => {
  const caixa = contasDeCaixa(contas, semFiltro);
  const dezembro = { inicio: "2026-12-01", fim: "2026-12-31" };
  const ts = [
    t({ tipo: "entrada", valorCentavos: 10000, data: "2026-12-02" }),
    t({ valorCentavos: 3000, data: "2026-12-10" }),
    t({ tipo: "transferencia", valorCentavos: 5000, contaDestinoId: "caixa", data: "2026-12-03" }), // dentro do caixa: zero
    t({ tipo: "transferencia", valorCentavos: 2000, contaDestinoId: "cdb", data: "2026-12-04" }), // saiu do caixa
    t({ contaId: "cartao", valorCentavos: 7777, data: "2026-12-05" }), // cartão não é caixa
    t({ valorCentavos: 4000, status: "pendente", vencimento: "2026-12-20", data: "2026-12-20" }),
  ];

  it("o saldo parte do real e termina no previsto", () => {
    const f = fluxoDeCaixa(linhas(ts), caixa, dezembro, 20000, HOJE);
    expect(f.entradas).toEqual({ realizado: 10000, previsto: 0 });
    expect(f.saidas).toEqual({ realizado: 5000, previsto: 4000 });
    expect(f.saldoInicial).toBe(15000); // 20000 hoje - (10000 - 5000)
    expect(f.saldoFinal).toBe(16000);
    expect(f.faixas).toHaveLength(31);
    expect(f.faixas.find((x) => x.inicio === HOJE)!.saldo).toBe(20000); // no dia de hoje, é o saldo real
    expect(f.faixas.at(-1)!.saldo).toBe(f.saldoFinal);
  });
  it("conta vencida e não paga pesa a partir de hoje, não no passado", () => {
    const f = fluxoDeCaixa(linhas([t({ status: "pendente", vencimento: "2026-12-05", valorCentavos: 700 })]), caixa, dezembro, 20000, HOJE);
    expect(f.faixas.find((x) => x.inicio === "2026-12-14")!.saldo).toBe(20000);
    expect(f.faixas.find((x) => x.inicio === HOJE)!.saldo).toBe(19300);
    const passado = fluxoDeCaixa(
      linhas([t({ status: "pendente", vencimento: "2026-11-05", valorCentavos: 700 })]),
      caixa,
      { inicio: "2026-11-01", fim: "2026-11-30" },
      20000,
      HOJE,
    );
    expect(passado.saldoFinal).toBe(20000);
  });
  it("fôlego: acha o menor saldo e o dia em que falta dinheiro se os clientes atrasarem", () => {
    const l = linhas([
      t({ tipo: "entrada", valorCentavos: 9000, status: "aprovado", vencimento: "2026-12-18" }),
      t({ valorCentavos: 6000, status: "pendente", vencimento: "2026-12-20" }),
      t({ valorCentavos: 1000, status: "pendente", vencimento: "2026-12-01" }),
      t({ valorCentavos: 99999, status: "pendente", vencimento: "2027-06-01" }), // fora da janela
    ]);
    expect(folegoDoCaixa(l, caixa, 5000, HOJE, 60)).toEqual({ atraso: 0, menor: 4000, menorEm: HOJE, negativoEm: null, final: 7000 });
    expect(folegoDoCaixa(l, caixa, 5000, HOJE, 60, 15)).toEqual({ atraso: 15, menor: -2000, menorEm: "2026-12-20", negativoEm: "2026-12-20", final: 7000 });
  });
  it("mês que ainda não começou soma o previsto até lá", () => {
    const janeiro = { inicio: "2027-01-01", fim: "2027-01-31" };
    const f = fluxoDeCaixa(linhas([...ts, t({ valorCentavos: 500, status: "pendente", vencimento: "2027-01-10" })]), caixa, janeiro, 20000, HOJE);
    expect(f.saldoInicial).toBe(16000);
    expect(f.saldoFinal).toBe(15500);
  });
  it("sem saldo de referência, mostra só entradas e saídas", () => {
    const f = fluxoDeCaixa(linhas(ts), caixa, dezembro, null, HOJE);
    expect([f.saldoInicial, f.saldoFinal, f.faixas[0].saldo]).toEqual([null, null, null]);
  });
  it("divide em dias, semanas ou meses sem buraco nem sobreposição", () => {
    const meses = faixasDoPeriodo("2026-01-01", "2026-12-31");
    expect(meses).toHaveLength(12);
    const semanas = faixasDoPeriodo("2026-10-01", "2026-12-31");
    expect([semanas[0].inicio, semanas.at(-1)!.fim]).toEqual(["2026-10-01", "2026-12-31"]);
    semanas.slice(1).forEach((s, i) => expect(Date.parse(s.inicio) - Date.parse(semanas[i].fim)).toBe(864e5));
  });
  it("período filtra pelo dia que vale", () => {
    expect(linhas(ts).filter((l) => noPeriodo(l, { inicio: "2026-12-20", fim: "2026-12-20" }))).toHaveLength(1);
  });
});

describe("CSV", () => {
  it("centavos exatos, texto protegido e aspas", () => {
    const csv = tabelaCSV(
      ["Nome", "Valor"],
      [
        ['=CMD("x")', 123456],
        ["a;b", -5],
        [null, 9007199254740991],
      ],
    );
    expect(csv.split("\r\n")).toEqual(["\uFEFFNome;Valor", `"'=CMD(""x"")";1234,56`, '"a;b";-0,05', ";90071992547409,91"]);
  });
});

describe("relatórios em CSV", () => {
  it("as somas das planilhas são as do resumo, para as mesmas linhas", () => {
    const l = linhas([
      t({ tipo: "entrada", valorCentavos: 50000 }),
      t({ valorCentavos: 12345, categoriaId: "a", categoria: "Aluguel", vencimento: HOJE }),
      t({ valorCentavos: 20001, status: "pendente", vencimento: "2026-12-20" }),
      t({ tipo: "entrada", valorCentavos: 345, reembolsoDeId: "x" }),
    ]);
    const r = resumoGerencial(l, HOJE);
    const fluxo = fluxoDeCaixa(l, contasDeCaixa(contas, semFiltro), { inicio: "2026-12-01", fim: "2026-12-31" }, 0, HOJE);
    const centavos = (v: string) => Number(v.replace(",", ""));
    const coluna = (rel: Parameters<typeof csvDoRelatorio>[0], n: number) =>
      csvDoRelatorio(rel, { linhas: l, fluxo }, HOJE)
        .split("\r\n")
        .slice(1)
        .reduce((s, x) => s + centavos(x.split(";").at(n)!), 0);
    expect(coluna("lancamentos", -1)).toBe(r.resultado.realizado + r.resultado.previsto);
    for (const rel of ["categorias", "centros", "empreendimentos"] as const) {
      expect([coluna(rel, 1), coluna(rel, 3), coluna(rel, 4)]).toEqual([r.receitas.realizado, r.despesas.realizado, r.despesas.previsto]);
    }
    expect(coluna("pagar", -1)).toBe(12345 + 20001);
    expect(coluna("fluxo", 2)).toBe(fluxo.entradas.realizado);
  });
});
