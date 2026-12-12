import { describe, expect, it } from "vitest";
import type { Movimento } from "./tipos";
import { periodoDaPergunta, responderLocal, type DadosAssistente } from "./assistente";

const HOJE = "2026-12-12";
let n = 0;
const mv = (data: string | null, tipo: string, descricao: string, valor: number, extra: Partial<Movimento> = {}): Movimento =>
  ({ id: String(n++), data, tipo, descricao, valorCentavos: valor, ...extra }) as Movimento;

const movs = [
  mv("2026-12-01", "entrada", "Salário", 300000),
  mv("2026-12-03", "saida", "Uber", 2500, { categoria: "Transporte" }),
  mv("2026-12-05", "saida", "Uber Eats", 4000, { categoria: "Alimentação" }),
  mv("2026-12-08", "saida", "Mercado", 20000, { categoria: "Alimentação" }),
  mv("2026-11-10", "saida", "Uber", 3000, { categoria: "Transporte" }),
  mv("2026-11-15", "saida", "Mercado", 10000, { categoria: "Alimentação" }),
];
const d: DadosAssistente = {
  movs,
  espera: [mv(null, "entrada", "Zeca", 6500, { pessoa: "Zeca" })],
  recorrencias: [],
  projecao: null,
  hoje: HOJE,
  modo: "por_compra",
};

describe("assistente", () => {
  it("entende o período", () => {
    expect(periodoDaPergunta("quanto gastei mes passado", HOJE)).toMatchObject({ inicio: "2026-11-01", fim: "2026-11-30" });
    expect(periodoDaPergunta("gastos em novembro", HOJE).inicio).toBe("2026-11-01");
    expect(periodoDaPergunta("gastos em dezembro", HOJE).inicio).toBe("2026-12-01");
    expect(periodoDaPergunta("ultimos 3 meses", HOJE)).toMatchObject({ inicio: "2026-10-01", fim: HOJE });
  });
  it("quanto gastei com uber (palavra da descrição)", () => {
    expect(responderLocal("Quanto gastei com Uber este mês?", d)?.texto).toBe("Você gastou R$ 65,00 com Uber este mês, em 2 vezes.");
  });
  it("por categoria, nos últimos meses", () => {
    expect(responderLocal("quanto gastei com alimentação nos últimos 2 meses", d)?.texto).toContain("R$ 340,00");
  });
  it("quem me deve", () => {
    expect(responderLocal("quanto o Zeca me deve?", d)?.texto).toBe("Zeca te deve R$ 65,00 (1 lançamento).");
  });
  it("sobrou", () => {
    expect(responderLocal("quanto sobrou?", d)?.texto).toBe("Sobraram R$ 2.735,00 este mês.");
  });
  it("maior gasto", () => {
    expect(responderLocal("qual meu maior gasto?", d)?.texto).toContain("Mercado: R$ 200,00");
  });
  it("não entende → null (vai para a IA)", () => {
    expect(responderLocal("me conta uma piada", d)).toBeNull();
  });
});

describe("assistente: dias, continuações e nomes", () => {
  it("últimos N dias e semanas", () => {
    expect(periodoDaPergunta("quanto gastei nos ultimos 5 dias", HOJE)).toMatchObject({ inicio: "2026-12-08", fim: HOJE, rotulo: "nos últimos 5 dias" });
    expect(periodoDaPergunta("gastos dos ultimos cinco dias", HOJE).inicio).toBe("2026-12-08");
    expect(periodoDaPergunta("ultimas 2 semanas", HOJE).inicio).toBe("2026-11-29");
    expect(periodoDaPergunta("semana passada", HOJE)).toMatchObject({ inicio: "2026-11-29", fim: "2026-12-05" });
  });
  it("mostra o nome com acento", () => {
    expect(responderLocal("quanto gastei em alimentacao", d)?.texto).toBe("Você gastou R$ 240,00 com Alimentação este mês, em 2 vezes.");
    expect(responderLocal("quanto gastei com uber", d)?.texto).toContain("com Uber este mês");
  });
  it("entende continuação com novo período", () => {
    const r1 = responderLocal("quanto eu gastei em alimentação nos ultimos 5 dias", d)!;
    expect(r1.texto).toBe("Você gastou R$ 200,00 com Alimentação nos últimos 5 dias, em 1 vez.");
    const r2 = responderLocal("mas quantos nos ultimos 10 dias?", d, r1.entendida)!;
    expect(r2.texto).toBe("Você gastou R$ 240,00 com Alimentação nos últimos 10 dias, em 2 vezes.");
    const r3 = responderLocal("e no mês passado?", d, r2.entendida)!;
    expect(r3.texto).toBe("Você gastou R$ 100,00 com Alimentação em novembro, em 1 vez.");
  });
  it("entende continuação com novo assunto", () => {
    const r1 = responderLocal("quanto gastei com mercado mês passado", d)!;
    const r2 = responderLocal("e com uber?", d, r1.entendida)!;
    expect(r2.texto).toBe("Você gastou R$ 30,00 com Uber em novembro, em 1 vez.");
  });
  it("sem pergunta anterior, continuação não é respondida", () => {
    expect(responderLocal("e nos ultimos 5 dias?", d)).toBeNull();
  });
});
