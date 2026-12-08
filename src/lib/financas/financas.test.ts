import { describe, expect, it } from "vitest";
import { SEED_DEZEMBRO, MODO_CARTAO_SEED } from "./seed-dezembro";
import {
  calcularResumo,
  filtrarPeriodo,
  maioresGastos,
  possiveisDuplicatas,
  riscoCartaoEmDobro,
  topEstabelecimentos,
  totaisPorPessoa,
} from "./calculos";
import { formatarBRL, parseValorBR, variacaoPercentual } from "./dinheiro";
import { formatarData, inicioDaSemana, ultimoDiaDaSemana } from "./datas";
import { padronizarCategoria, sugerirCategoria, CATEGORIAS_PADRAO } from "./categorias";
import { chaveDuplicata } from "./texto";
import type { Movimento } from "./tipos";

const resumo = calcularResumo(SEED_DEZEMBRO, MODO_CARTAO_SEED);

describe("dados de teste de dezembro/2026 (resultados esperados)", () => {
  it("total recebido: R$ 1.204,00", () => expect(formatarBRL(resumo.entradas)).toBe("R$ 1.204,00"));
  it("total gasto: R$ 560,86", () => expect(formatarBRL(resumo.saidas)).toBe("R$ 560,86"));
  it("investido: R$ 63,90", () => expect(formatarBRL(resumo.investido)).toBe("R$ 63,90"));
  it("saldo: R$ 579,24", () => expect(formatarBRL(resumo.saldo)).toBe("R$ 579,24"));

  it("gastos por categoria, do maior para o menor", () => {
    expect(resumo.porCategoria.map((c) => [c.categoria, formatarBRL(c.total)])).toEqual([
      ["Transferência para pessoas", "R$ 188,70"],
      ["Transporte", "R$ 104,74"],
      ["Combustível", "R$ 80,00"],
      ["Alimentação", "R$ 62,50"],
      ["Cartão de crédito", "R$ 62,02"],
      ["Lazer", "R$ 50,00"],
      ["Assinaturas", "R$ 12,90"],
    ]);
  });

  it("soma das categorias = total gasto", () => {
    expect(resumo.porCategoria.reduce((s, c) => s + c.total, 0)).toBe(resumo.saidas);
  });

  it("Uber: 6 corridas, R$ 104,74, média R$ 17,46", () => {
    const uber = topEstabelecimentos(SEED_DEZEMBRO, MODO_CARTAO_SEED).find((e) => e.nome === "Uber")!;
    expect(uber.quantidade).toBe(6);
    expect(formatarBRL(uber.total)).toBe("R$ 104,74");
    expect(formatarBRL(uber.media)).toBe("R$ 17,46");
  });

  it("Malu recebeu R$ 188,70", () => {
    const malu = totaisPorPessoa(SEED_DEZEMBRO).find((p) => p.pessoa === "Malu")!;
    expect(malu.enviado).toBe(18870);
    expect(malu.recebido).toBe(0);
  });

  it("maior gasto do mês", () => {
    expect(maioresGastos(SEED_DEZEMBRO, MODO_CARTAO_SEED, 1)[0].valorCentavos).toBe(8000);
  });

  it("investimento sem data fica fora do filtro do mês até receber data", () => {
    const dez = filtrarPeriodo(SEED_DEZEMBRO, "2026-12-01", "2026-12-31");
    expect(calcularResumo(dez, MODO_CARTAO_SEED).investido).toBe(0);
    const comData = SEED_DEZEMBRO.map((m) => (m.tipo === "investimento" ? { ...m, data: "2026-12-07" } : m));
    const r = calcularResumo(filtrarPeriodo(comData, "2026-12-01", "2026-12-31"), MODO_CARTAO_SEED);
    expect(r.investido).toBe(6390);
    expect(r.saldo).toBe(57924);
  });
});

describe("regra do cartão de crédito", () => {
  it("modo 'por compra': o pagamento da fatura não conta como gasto", () => {
    const r = calcularResumo(SEED_DEZEMBRO, "por_compra");
    expect(r.saidas).toBe(56086 - 6202);
    expect(r.faturasIgnoradas).toBe(6202);
    expect(r.porCategoria.find((c) => c.categoria === "Cartão de crédito")).toBeUndefined();
  });

  it("modo 'por compra' nunca conta em dobro: compras + fatura = só as compras", () => {
    const movs: Movimento[] = [
      { id: "1", tipo: "saida", valorCentavos: 3000, data: "2026-12-01", descricao: "Mercado", categoria: "Alimentação", formaPagamento: "credito" },
      { id: "2", tipo: "saida", valorCentavos: 2000, data: "2026-12-02", descricao: "Farmácia", categoria: "Saúde", formaPagamento: "credito" },
      { id: "3", tipo: "saida", valorCentavos: 5000, data: "2026-12-10", descricao: "Fatura", categoria: "Cartão de crédito", ehPagamentoFatura: true },
    ];
    expect(calcularResumo(movs, "por_compra").saidas).toBe(5000);
    expect(calcularResumo(movs, "so_fatura").saidas).toBe(10000);
    expect(riscoCartaoEmDobro(movs, "so_fatura")).toBe(true);
    expect(riscoCartaoEmDobro(movs, "por_compra")).toBe(false);
    expect(riscoCartaoEmDobro(SEED_DEZEMBRO, MODO_CARTAO_SEED)).toBe(false);
  });
});

describe("transferências e reembolsos", () => {
  it("transferência entre contas próprias não altera nenhum total", () => {
    const com = [...SEED_DEZEMBRO, { id: "t", tipo: "transferencia" as const, valorCentavos: 50000, data: "2026-12-05", descricao: "Para poupança" }];
    expect(calcularResumo(com, MODO_CARTAO_SEED)).toEqual(resumo);
  });

  it("reembolso abate o gasto e não conta como renda", () => {
    const movs: Movimento[] = [
      { id: "bar", tipo: "saida", valorCentavos: 10000, data: "2026-12-05", descricao: "Bar", categoria: "Lazer" },
      { id: "volta", tipo: "entrada", valorCentavos: 5000, data: "2026-12-06", descricao: "Zeca", pessoa: "Zeca", reembolsoDeId: "bar" },
      { id: "sal", tipo: "entrada", valorCentavos: 80000, data: "2026-12-04", descricao: "Salário" },
    ];
    const r = calcularResumo(movs, "so_fatura");
    expect(r.entradas).toBe(80000);
    expect(r.saidas).toBe(5000);
    expect(r.porCategoria).toEqual([{ categoria: "Lazer", total: 5000 }]);
    expect(r.saldo).toBe(75000);
  });
});

describe("duplicatas", () => {
  it("mesma data, valor e descrição (ignorando caixa e acento) é possível duplicata", () => {
    const novo: Movimento = { id: "n1", tipo: "saida", valorCentavos: 2093, data: "2026-12-04", descricao: "  UBER " };
    const outro: Movimento = { id: "n2", tipo: "saida", valorCentavos: 2094, data: "2026-12-04", descricao: "Uber" };
    expect([...possiveisDuplicatas([novo, outro], SEED_DEZEMBRO)]).toEqual(["n1"]);
  });
  it("conta diferente não é duplicata", () => {
    const a = { data: "2026-12-04", valorCentavos: 2093, descricao: "Uber", contaId: "nubank" };
    const b = { ...a, contaId: "inter" };
    expect(chaveDuplicata(a)).not.toBe(chaveDuplicata(b));
  });
});

describe("formatos brasileiros", () => {
  it("formata moeda", () => {
    expect(formatarBRL(0)).toBe("R$ 0,00");
    expect(formatarBRL(5)).toBe("R$ 0,05");
    expect(formatarBRL(123456789)).toBe("R$ 1.234.567,89");
    expect(formatarBRL(-2093)).toBe("− R$ 20,93");
  });
  it("lê valores", () => {
    expect(parseValorBR("20,93")).toBe(2093);
    expect(parseValorBR("R$ 1.204,00")).toBe(120400);
    expect(parseValorBR("80")).toBe(8000);
    expect(parseValorBR("63,9")).toBe(6390);
    expect(parseValorBR("1.204")).toBe(120400);
    expect(parseValorBR("20.93")).toBe(2093);
    expect(parseValorBR("abc")).toBeNull();
    expect(parseValorBR("1,2,3")).toBeNull();
  });
  it("datas dd/mm/aaaa e semana começando no domingo", () => {
    expect(formatarData("2026-12-04")).toBe("04/12/2026");
    expect(inicioDaSemana("2026-12-08")).toBe("2026-12-06"); // terça → domingo
    expect(ultimoDiaDaSemana("2026-12-08", 6)).toBe("2026-12-05");
  });
  it("variação percentual", () => {
    expect(variacaoPercentual(150, 100)).toBe(50);
    expect(variacaoPercentual(50, 100)).toBe(-50);
    expect(variacaoPercentual(10, 0)).toBeNull();
  });
});

describe("categorias", () => {
  const nomes = CATEGORIAS_PADRAO.map((c) => c.nome);
  it("padroniza nomes diferentes para a mesma categoria", () => {
    expect(padronizarCategoria("Cartão", nomes)).toBe("Cartão de crédito");
    expect(padronizarCategoria("cartao de credito", nomes)).toBe("Cartão de crédito");
    expect(padronizarCategoria("Bar", nomes)).toBe("Lazer");
    expect(padronizarCategoria("xyz", nomes)).toBeNull();
  });
  it("sugere por palavra-chave e respeita o que o usuário ensinou", () => {
    expect(sugerirCategoria("Uber *trip")).toBe("Transporte");
    expect(sugerirCategoria("Posto Shell")).toBe("Combustível");
    expect(sugerirCategoria("Bar do Zé")).toBe("Lazer");
    expect(sugerirCategoria("Bar do Zé", [{ padrao: "bar do ze", categoria: "Alimentação" }])).toBe("Alimentação");
    expect(sugerirCategoria("Qualquer coisa")).toBeNull();
  });
});
