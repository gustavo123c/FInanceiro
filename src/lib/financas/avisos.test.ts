import { describe, expect, it } from "vitest";
import { montarAvisos, type DadosAvisoUsuario } from "./avisos";

const base: DadosAvisoUsuario = { usuario_id: "u", hoje: "2026-12-12", inscricoes: [], vencendo: [], limites: [], semana: 0, semana_anterior: 0 };

describe("avisos", () => {
  it("nada a avisar", () => {
    expect(montarAvisos(base)).toEqual([]);
  });
  it("uma conta vence amanhã", () => {
    const [a] = montarAvisos({ ...base, vencendo: [{ id: "r1", descricao: "Luz", valor: 18000, data: "2026-12-13" }] });
    expect(a.titulo).toBe("Amanhã vence: Luz");
    expect(a.corpo).toContain("R$ 180,00");
    expect(a.chaves).toEqual(["vence:r1:2026-12-13"]);
  });
  it("várias contas vencem amanhã", () => {
    const [a] = montarAvisos({
      ...base,
      vencendo: [
        { id: "r1", descricao: "Luz", valor: 18000, data: "2026-12-13" },
        { id: "r2", descricao: "Internet", valor: 9990, data: "2026-12-13" },
      ],
    });
    expect(a.titulo).toBe("Amanhã vencem 2 contas");
    expect(a.corpo).toBe("Luz (R$ 180,00) e Internet (R$ 99,90). Total: R$ 279,90.");
  });
  it("o que não entrou ontem", () => {
    const ana = { id: "t1", descricao: "Cartaz", pessoa: "Loja Girassol", valor: 76000, data: "2026-12-11" };
    const [a] = montarAvisos({ ...base, receber: [ana] });
    expect(a).toMatchObject({ titulo: "Não entrou ontem: Cartaz", chaves: ["receber:t1:2026-12-11"], url: "/vencimentos?tipo=receber" });
    expect(a.corpo).toContain("R$ 760,00 de Loja Girassol.");
    const [b] = montarAvisos({ ...base, receber: [ana, { ...ana, id: "t2", descricao: "Caio", pessoa: "Caio", valor: 5000 }] });
    expect([b.titulo, b.corpo]).toEqual(["2 valores não entraram ontem", "Cartaz, de Loja Girassol e Caio. Total: R$ 810,00."]);
  });
  it("limites: 80% e estourado", () => {
    const avisos = montarAvisos({
      ...base,
      limites: [
        { id: "m1", categoria: "Alimentação", limite: 100000, gasto: 85000 },
        { id: "m2", categoria: "Lazer", limite: 20000, gasto: 25000 },
        { id: "m3", categoria: "Casa", limite: 50000, gasto: 1000 },
      ],
    });
    expect(avisos.map((a) => a.titulo)).toEqual(["Alimentação: 85% do limite", "Limite de Lazer estourado"]);
    expect(avisos[1].chaves).toEqual(["limite:m2:2026-12:100", "limite:m2:2026-12:80"]);
  });
  it("resumo só no domingo", () => {
    expect(montarAvisos({ ...base, semana: 50000, semana_anterior: 60000 })).toEqual([]);
    const [a] = montarAvisos({ ...base, hoje: "2026-12-13", semana: 50000, semana_anterior: 60000 });
    expect(a.titulo).toBe("Sua semana: R$ 500,00 em gastos");
    expect(a.corpo).toBe("17% a menos que na semana anterior. Mandou bem!");
  });
  it("domingo: onde pesou e quanto dá para gastar", () => {
    const domingo = { ...base, hoje: "2026-12-13", semana: 50000, semana_maior: { categoria: "Lazer", total: 21000 } };
    const corpo = (x: object) => montarAvisos({ ...domingo, ...x })[0].corpo;
    // 19 dias até o fim do mês: (570 − 190) ÷ 19 × 7
    expect(corpo({ sobra_do_mes: 57000, a_pagar_no_mes: 19000 })).toBe("Pesou mais em Lazer: R$ 210,00. Dá para gastar R$ 140,00 nesta semana.");
    expect(corpo({ sobra_do_mes: 10000, a_pagar_no_mes: 19000 })).toBe("Pesou mais em Lazer: R$ 210,00. O que entrou no mês já está comprometido.");
    expect(corpo({ hoje: "2026-12-27", sobra_do_mes: 10000, a_pagar_no_mes: 0 })).toContain("Dá para gastar R$ 100,00 até o mês acabar.");
    expect(corpo({ hoje: "2027-01-03", sobra_do_mes: -5000, a_pagar_no_mes: 0 })).toBe("Pesou mais em Lazer: R$ 210,00.");
  });
});
