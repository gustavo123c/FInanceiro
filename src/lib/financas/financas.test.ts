import { describe, expect, it } from "vitest";
import { SEED_DEZEMBRO, MODO_CARTAO_SEED } from "./seed-dezembro";
import { calcularResumo, filtrarPeriodo, maioresGastos, riscoCartaoEmDobro, topEstabelecimentos, totaisPorPessoa } from "./calculos";
import { formatarBRL, parseValorBR, variacaoPercentual } from "./dinheiro";
import { formatarData, ultimoDiaDaSemana } from "./datas";
import { padronizarCategoria, sugerirCategoria, CATEGORIAS_PADRAO } from "./categorias";
import { chaveDuplicata } from "./texto";
import type { Movimento } from "./tipos";

const resumo = calcularResumo(SEED_DEZEMBRO, MODO_CARTAO_SEED);

describe("dados de teste de dezembro/2026 (resultados esperados)", () => {
  it("total recebido: R$ 1.823,00", () => expect(formatarBRL(resumo.entradas)).toBe("R$ 1.823,00"));
  it("total gasto: R$ 577,75", () => expect(formatarBRL(resumo.saidas)).toBe("R$ 577,75"));
  it("investido: R$ 100,50", () => expect(formatarBRL(resumo.investido)).toBe("R$ 100,50"));
  it("saldo: R$ 1.144,75", () => expect(formatarBRL(resumo.saldo)).toBe("R$ 1.144,75"));

  it("gastos por categoria, do maior para o menor", () => {
    expect(resumo.porCategoria.map((c) => [c.categoria, formatarBRL(c.total)])).toEqual([
      ["Transferência para pessoas", "R$ 147,30"],
      ["Transporte", "R$ 118,80"],
      ["Combustível", "R$ 95,00"],
      ["Cartão de crédito", "R$ 88,75"],
      ["Alimentação", "R$ 61,00"],
      ["Lazer", "R$ 45,00"],
      ["Assinaturas", "R$ 21,90"],
    ]);
  });

  it("soma das categorias = total gasto", () => {
    expect(resumo.porCategoria.reduce((s, c) => s + c.total, 0)).toBe(resumo.saidas);
  });

  it("Uber: 6 corridas, R$ 118,80, média R$ 19,80", () => {
    const uber = topEstabelecimentos(SEED_DEZEMBRO, MODO_CARTAO_SEED).find((e) => e.nome === "Uber")!;
    expect(uber.quantidade).toBe(6);
    expect(formatarBRL(uber.total)).toBe("R$ 118,80");
    expect(formatarBRL(uber.media)).toBe("R$ 19,80");
  });

  it("Nina recebeu R$ 147,30", () => {
    const nina = totaisPorPessoa(SEED_DEZEMBRO).find((p) => p.pessoa === "Nina")!;
    expect(nina.enviado).toBe(14730);
    expect(nina.recebido).toBe(0);
  });

  it("maior gasto do mês", () => {
    expect(maioresGastos(SEED_DEZEMBRO, MODO_CARTAO_SEED, 1)[0].valorCentavos).toBe(9500);
  });

  it("investimento sem data fica fora do filtro do mês até receber data", () => {
    const dez = filtrarPeriodo(SEED_DEZEMBRO, "2026-12-01", "2026-12-31");
    expect(calcularResumo(dez, MODO_CARTAO_SEED).investido).toBe(0);
    const comData = SEED_DEZEMBRO.map((m) => (m.tipo === "investimento" ? { ...m, data: "2026-12-07" } : m));
    const r = calcularResumo(filtrarPeriodo(comData, "2026-12-01", "2026-12-31"), MODO_CARTAO_SEED);
    expect(r.investido).toBe(10050);
    expect(r.saldo).toBe(114475);
  });
});

describe("regra do cartão de crédito", () => {
  it("modo 'por compra': o pagamento da fatura não conta como gasto", () => {
    const r = calcularResumo(SEED_DEZEMBRO, "por_compra");
    expect(r.saidas).toBe(57775 - 8875);
    expect(r.faturasIgnoradas).toBe(8875);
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
      { id: "volta", tipo: "entrada", valorCentavos: 5000, data: "2026-12-06", descricao: "Caio", pessoa: "Caio", reembolsoDeId: "bar" },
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
  it("mesma data, valor e descrição, ignorando caixa e acento, é a mesma chave", () => {
    const uber = { data: "2026-12-04", valorCentavos: 2450, descricao: "Uber" };
    expect(chaveDuplicata({ ...uber, descricao: "  UBER " })).toBe(chaveDuplicata(uber));
    expect(chaveDuplicata({ ...uber, valorCentavos: 2094 })).not.toBe(chaveDuplicata(uber));
  });
  it("conta diferente não é duplicata", () => {
    const a = { data: "2026-12-04", valorCentavos: 2450, descricao: "Uber", contaId: "nubank" };
    const b = { ...a, contaId: "inter" };
    expect(chaveDuplicata(a)).not.toBe(chaveDuplicata(b));
  });
});

describe("formatos brasileiros", () => {
  it("formata moeda", () => {
    expect(formatarBRL(0)).toBe("R$ 0,00");
    expect(formatarBRL(5)).toBe("R$ 0,05");
    expect(formatarBRL(123456789)).toBe("R$ 1.234.567,89");
    expect(formatarBRL(-2450)).toBe("− R$ 24,50");
  });
  it("lê valores", () => {
    expect(parseValorBR("24,50")).toBe(2450);
    expect(parseValorBR("R$ 1.823,00")).toBe(182300);
    expect(parseValorBR("80")).toBe(8000);
    expect(parseValorBR("63,9")).toBe(6390);
    expect(parseValorBR("1.204")).toBe(120400);
    expect(parseValorBR("24.50")).toBe(2450);
    expect(parseValorBR("abc")).toBeNull();
    expect(parseValorBR("1,2,3")).toBeNull();
  });
  it("datas dd/mm/aaaa e último dia da semana", () => {
    expect(formatarData("2026-12-04")).toBe("04/12/2026");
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
    // Como aparecem no extrato e na fatura
    expect(
      ["MERCADO PAGO *LOJA", "MERCADO PAGO", "Uber* Eats", "POSTO DE SAUDE", "99APP *99App", "ASSAI ATACADISTA", "PAGUE MENOS 12"].map((n) =>
        sugerirCategoria(n),
      ),
    ).toEqual(["Compras", null, "Alimentação", "Saúde", "Transporte", "Alimentação", "Saúde"]);
    expect(sugerirCategoria("Bar do Zé")).toBe("Lazer");
    expect(sugerirCategoria("Bar do Zé", [{ padrao: "bar do ze", categoria: "Alimentação" }])).toBe("Alimentação");
    expect(sugerirCategoria("Qualquer coisa")).toBeNull();
  });
});
