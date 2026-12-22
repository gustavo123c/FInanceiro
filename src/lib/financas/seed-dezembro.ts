// Dados INVENTADOS de dezembro/2026, usados só nos testes. O repositório é público: nunca coloque aqui lançamentos ou nomes reais.
// A pessoa do exemplo acompanha o cartão "só pela fatura": por isso a fatura de R$ 88,75 conta como gasto.
import type { Movimento } from "./tipos";
import type { ModoCartao } from "./tipos";

export const MODO_CARTAO_SEED: ModoCartao = "so_fatura";

type Linha = Omit<Movimento, "id">;

const e = (data: string, descricao: string, valorCentavos: number, pessoa: string | null): Linha => ({
  tipo: "entrada",
  data,
  descricao,
  valorCentavos,
  pessoa,
  formaPagamento: pessoa ? "pix" : null,
  categoria: null,
});
const s = (data: string, descricao: string, categoria: string, valorCentavos: number, extra: Partial<Linha> = {}): Linha => ({
  tipo: "saida",
  data,
  descricao,
  categoria,
  valorCentavos,
  ...extra,
});

const linhas: Linha[] = [
  e("2026-12-04", "Salário", 150000, null),
  e("2026-12-05", "Caio", 5500, "Caio"),
  e("2026-12-07", "Igor", 2800, "Igor"),
  e("2026-12-07", "Renata", 24000, "Renata"),

  s("2026-12-04", "Fatura cartão de crédito", "Cartão de crédito", 8875, { ehPagamentoFatura: true, formaPagamento: "pix" }),
  s("2026-12-04", "Uber", "Transporte", 2450, { formaPagamento: "pix" }),
  s("2026-12-05", "Bar", "Lazer", 4500, { formaPagamento: "pix" }),
  s("2026-12-05", "Uber", "Transporte", 1730, { formaPagamento: "pix" }),
  s("2026-12-06", "Gasolina", "Combustível", 9500, { formaPagamento: "debito" }),
  s("2026-12-06", "Nina", "Transferência para pessoas", 7000, { pessoa: "Nina", formaPagamento: "pix" }),
  s("2026-12-06", "Nina", "Transferência para pessoas", 4230, { pessoa: "Nina", formaPagamento: "pix" }),
  s("2026-12-06", "Uber", "Transporte", 3120, { formaPagamento: "pix" }),
  s("2026-12-06", "Spotify", "Assinaturas", 2190, { formaPagamento: "pix" }),
  s("2026-12-06", "Nina", "Transferência para pessoas", 3500, { pessoa: "Nina", formaPagamento: "pix" }),
  s("2026-12-06", "Comida", "Alimentação", 4860, { formaPagamento: "pix" }),
  s("2026-12-06", "Uber", "Transporte", 2240, { formaPagamento: "pix" }),
  s("2026-12-07", "Comida", "Alimentação", 1240, { formaPagamento: "pix" }),
  s("2026-12-07", "Uber", "Transporte", 960, { formaPagamento: "pix" }),
  s("2026-12-07", "Uber", "Transporte", 1380, { formaPagamento: "pix" }),

  // Sem data informada: o app pede a data ao usuário.
  { tipo: "investimento", data: null, descricao: "Investimento", valorCentavos: 10050, categoria: null },
];

export const SEED_DEZEMBRO: Movimento[] = linhas.map((l, i) => ({ id: `seed-${i + 1}`, ...l }));
