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
    expect(responderLocal("Quanto gastei com Uber este mês?", d)?.texto).toBe("Você gastou R$ 65,00 com uber este mês, em 2 vezes.");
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
