import { describe, expect, it } from "vitest";
import { SEED_DEZEMBRO, MODO_CARTAO_SEED } from "./seed-dezembro";
import { calcularResumo, filtrarPeriodo } from "./calculos";
import {
  composicao,
  compararCategorias,
  detectarRecorrencias,
  formatarCurto,
  fraseComparacaoSaldo,
  fraseRitmo,
  gastoPorDia,
  gerarInsights,
  previsaoDoMes,
  resumoPorMes,
  ritmoDoMes,
  taxaDeEconomia,
} from "./analise";
import { deslocarMes, intervaloAnterior, intervaloDoPeriodo, mesSelecionado, rotuloDiaLongo, rotuloMes } from "./periodo";
import { lerOFX } from "./ofx";
import type { Movimento } from "./tipos";

const HOJE = "2026-12-08";
const DEZ = filtrarPeriodo(SEED_DEZEMBRO, "2026-12-01", "2026-12-31");
const r = calcularResumo(SEED_DEZEMBRO, MODO_CARTAO_SEED);

describe("período", () => {
  it("mês da URL ou mês atual", () => {
    expect(mesSelecionado("2026-11", HOJE)).toBe("2026-11");
    expect(mesSelecionado("lixo", HOJE)).toBe("2026-12");
    expect(deslocarMes("2026-01", -1)).toBe("2025-12");
    expect(deslocarMes("2026-12", 1)).toBe("2027-01");
  });
  it("rótulos pt-BR sem capitalizar o 'de'", () => {
    expect(rotuloMes("2026-12")).toBe("Dezembro 2026");
    expect(rotuloDiaLongo("2026-12-06", HOJE)).toBe("Domingo, 6 de dez.");
    expect(rotuloDiaLongo("2026-12-07", HOJE)).toBe("Ontem");
    expect(rotuloDiaLongo("2026-12-08", HOJE)).toBe("Hoje");
  });
  it("intervalos e período anterior", () => {
    const i = intervaloDoPeriodo("3m", "2026-12");
    expect(i).toMatchObject({ inicio: "2026-10-01", fim: "2026-12-31", meses: ["2026-10", "2026-11", "2026-12"] });
    expect(intervaloAnterior(i)).toMatchObject({ inicio: "2026-07-01", fim: "2026-09-30" });
    expect(intervaloDoPeriodo("ano", "2026-03").meses).toHaveLength(12);
    expect(intervaloAnterior(intervaloDoPeriodo("mes", "2026-12")).meses).toEqual(["2026-11"]);
  });
});

describe("Início", () => {
  it("composição do mês: gasto + investido + sobra = 100% do recebido", () => {
    const c = composicao(r);
    expect(c.gasto + c.investido + c.sobra).toBeCloseTo(1, 10);
    expect(c.gasto).toBeCloseTo(56086 / 120400, 10);
    expect(c.excedente).toBe(0);
  });
  it("gasto por dia soma o total gasto do mês", () => {
    const dias = gastoPorDia(DEZ, "2026-12", MODO_CARTAO_SEED);
    expect(dias.reduce((a, b) => a + b, 0)).toBe(56086);
    expect(dias[5]).toBe(8000 + 8000 + 5870 + 3538 + 1290 + 5000 + 5600 + 1890); // dia 6
  });
  it("ritmo sem histórico não inventa comparação", () => {
    const rt = ritmoDoMes(DEZ, "2026-12", [{ mes: "2026-11", movs: [] }], HOJE, MODO_CARTAO_SEED);
    expect(rt.media).toBeNull();
    expect(rt.atual).toHaveLength(8);
    expect(rt.atual[7]).toBe(56086);
    expect(fraseRitmo(rt)).toMatch(/Ainda não há meses anteriores/);
  });
  it("ritmo compara com a média dos meses anteriores no mesmo dia", () => {
    const nov: Movimento[] = [{ id: "n", tipo: "saida", valorCentavos: 60000, data: "2026-11-03", descricao: "Aluguel" }];
    const rt = ritmoDoMes(DEZ, "2026-12", [{ mes: "2026-11", movs: nov }], HOJE, MODO_CARTAO_SEED);
    expect(rt.mesesComparados).toBe(1);
    expect(rt.variacao).toBeCloseTo((56086 - 60000) / 60000, 10);
    expect(fraseRitmo(rt)).toBe("Você está 7% abaixo do seu ritmo normal.");
    expect(fraseRitmo({ ...rt, variacao: 2 })).toBe("Você está gastando 3× o seu ritmo normal.");
    expect(fraseRitmo({ ...rt, variacao: 1.5 })).toBe("Você está gastando 2,5× o seu ritmo normal.");
    expect(fraseRitmo({ ...rt, variacao: 20.43 })).toBe("Você está gastando 21× o seu ritmo normal.");
  });
  it("frase de comparação do saldo", () => {
    expect(fraseComparacaoSaldo(57924, 45924, "2026-11")).toBe("R$ 120,00 a mais que novembro");
    expect(fraseComparacaoSaldo(100, 200, "2026-11")).toBe("R$ 1,00 a menos que novembro");
    expect(fraseComparacaoSaldo(100, null, "2026-11")).toBeNull();
  });
});

describe("Resumo", () => {
  it("resumo por mês bate com o resumo do mês", () => {
    const [nov, dez] = resumoPorMes(SEED_DEZEMBRO, ["2026-11", "2026-12"], MODO_CARTAO_SEED);
    expect(nov).toMatchObject({ entradas: 0, saidas: 0 });
    expect(dez).toMatchObject({ entradas: 120400, saidas: 56086, investido: 0 }); // investimento sem data fica fora
  });
  it("taxa de economia", () => {
    expect(taxaDeEconomia(r)).toBeCloseTo((120400 - 56086) / 120400, 10);
    expect(taxaDeEconomia(calcularResumo([], "por_compra"))).toBeNull();
  });
  it("comparação por categoria com o mês anterior", () => {
    const nov: Movimento[] = [{ id: "u", tipo: "saida", valorCentavos: 7000, data: "2026-11-10", descricao: "Uber", categoria: "Transporte" }];
    const c = compararCategorias(r, calcularResumo(nov, MODO_CARTAO_SEED));
    const t = c.find((x) => x.categoria === "Transporte")!;
    expect(t.anterior).toBe(7000);
    expect(t.variacao).toBeCloseTo((10474 - 7000) / 7000, 10);
    expect(c.find((x) => x.categoria === "Lazer")!.variacao).toBeNull();
    expect(c.reduce((s, x) => s + x.participacao, 0)).toBeCloseTo(1, 10);
  });
  it("insights usam só números reais (no máximo 3)", () => {
    const ins = gerarInsights(DEZ, [], MODO_CARTAO_SEED, "novembro");
    expect(ins.length).toBeLessThanOrEqual(3);
    expect(ins).toContain("Uber: 6 vezes, R$ 104,74 no total, média de R$ 17,46.");
    expect(ins).toContain("Seu maior gasto foi Gasolina, R$ 80,00.");
    expect(gerarInsights([], [], MODO_CARTAO_SEED, "novembro")).toEqual([]);
  });
  it("valores curtos para eixos", () => {
    expect(formatarCurto(120400)).toBe("R$ 1,2 mil");
    expect(formatarCurto(98000)).toBe("R$ 980");
    expect(formatarCurto(1500000)).toBe("R$ 15 mil");
    expect(formatarCurto(100000)).toBe("R$ 1 mil");
  });
});

describe("recorrências detectadas", () => {
  it("mesmo valor, mesma descrição, dia parecido em meses diferentes", () => {
    const movs: Movimento[] = [
      { id: "1", tipo: "saida", valorCentavos: 1290, data: "2026-10-06", descricao: "Spotify" },
      { id: "2", tipo: "saida", valorCentavos: 1290, data: "2026-11-07", descricao: "spotify" },
      { id: "3", tipo: "saida", valorCentavos: 1290, data: "2026-12-06", descricao: "Spotify" },
      { id: "4", tipo: "saida", valorCentavos: 2093, data: "2026-12-04", descricao: "Uber" },
    ];
    expect(detectarRecorrencias(movs)).toEqual([{ descricao: "Spotify", valorCentavos: 1290, dia: 6, meses: 3, tipo: "saida" }]);
    expect(detectarRecorrencias(movs, ["Spotify"])).toEqual([]);
  });
});

describe("OFX", () => {
  it("lê transações do extrato", () => {
    const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261204120000[-3:BRT]<TRNAMT>-20.93<FITID>1<MEMO>UBER *TRIP</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>65.00<FITID>2<NAME>PIX ZECA</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    expect(lerOFX(ofx)).toEqual([
      ["Data", "Descrição", "Valor"],
      ["2026-12-04", "UBER *TRIP", -20.93],
      ["2026-12-05", "PIX ZECA", 65],
    ]);
  });
});

describe("previsão do mês", () => {
  const base = { mesesComparados: 0, variacao: null };
  it("sem histórico, projeta a média diária", () => {
    const atual = Array.from({ length: 10 }, (_, i) => (i + 1) * 1000); // R$ 10 por dia
    const p = previsaoDoMes({ ...base, atual, media: null, diaReferencia: 10 }, "2026-11", 50000)!;
    expect(p.gastoPrevisto).toBe(30000);
    expect(p.saldoPrevisto).toBe(50000 - 20000);
    expect(p.baseadaEm).toBe("media-diaria");
  });
  it("com histórico, segue o formato dos meses anteriores", () => {
    // Nos meses anteriores metade do gasto acontecia até o dia 10.
    const media = Array.from({ length: 30 }, (_, i) => (i < 10 ? (i + 1) * 500 : 5000 + (i - 9) * 250));
    const atual = Array.from({ length: 10 }, (_, i) => (i + 1) * 600);
    const p = previsaoDoMes({ ...base, atual, media, diaReferencia: 10 }, "2026-11", 10000)!;
    expect(p.gastoPrevisto).toBe(Math.round(6000 * (media[29] / media[9])));
    expect(p.baseadaEm).toBe("historico");
  });
  it("não prevê no começo nem no último dia", () => {
    expect(previsaoDoMes({ ...base, atual: [100, 200], media: null, diaReferencia: 2 }, "2026-11", 0)).toBeNull();
    expect(previsaoDoMes({ ...base, atual: Array(30).fill(1), media: null, diaReferencia: 30 }, "2026-11", 0)).toBeNull();
  });
});

describe("retrospectiva", () => {
  it("monta os destaques do mês do exemplo", async () => {
    const { montarRetrospectiva } = await import("./retrospectiva");
    const r = montarRetrospectiva(SEED_DEZEMBRO, [], "2026-12", MODO_CARTAO_SEED)!;
    const resumo = calcularResumo(DEZ, MODO_CARTAO_SEED);
    expect(r.gastos).toBe(resumo.saidas);
    expect(r.saldo).toBe(resumo.saldo);
    expect(r.categoria?.nome).toBe(resumo.porCategoria[0].categoria);
    expect(r.maiorGasto?.valor).toBeGreaterThan(0);
    expect(r.dias).toBe(31);
    expect(r.comparacao).toBeNull();
    expect(montarRetrospectiva(SEED_DEZEMBRO, [], "2026-05", MODO_CARTAO_SEED)).toBeNull();
  });
});
