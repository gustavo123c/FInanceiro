// Dados de teste de dezembro/2026 (usados no seed do banco e nos testes).
// O usuário acompanha o cartão "só pela fatura": por isso a fatura de R$ 62,02 conta como gasto.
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
  e("2026-12-04", "Salário", 80000, null),
  e("2026-12-05", "Zeca", 6500, "Zeca"),
  e("2026-12-07", "Heitor", 1900, "Heitor"),
  e("2026-12-07", "Claudia", 32000, "Claudia"),

  s("2026-12-04", "Fatura cartão de crédito", "Cartão de crédito", 6202, { ehPagamentoFatura: true, formaPagamento: "pix" }),
  s("2026-12-04", "Uber", "Transporte", 2093, { formaPagamento: "pix" }),
  s("2026-12-05", "Bar", "Lazer", 5000, { formaPagamento: "pix" }),
  s("2026-12-05", "Uber", "Transporte", 1496, { formaPagamento: "pix" }),
  s("2026-12-06", "Gasolina", "Combustível", 8000, { formaPagamento: "debito" }),
  s("2026-12-06", "Malu", "Transferência para pessoas", 8000, { pessoa: "Malu", formaPagamento: "pix" }),
  s("2026-12-06", "Malu", "Transferência para pessoas", 5870, { pessoa: "Malu", formaPagamento: "pix" }),
  s("2026-12-06", "Uber", "Transporte", 3538, { formaPagamento: "pix" }),
  s("2026-12-06", "Spotify", "Assinaturas", 1290, { formaPagamento: "pix" }),
  s("2026-12-06", "Malu", "Transferência para pessoas", 5000, { pessoa: "Malu", formaPagamento: "pix" }),
  s("2026-12-06", "Comida", "Alimentação", 5600, { formaPagamento: "pix" }),
  s("2026-12-06", "Uber", "Transporte", 1890, { formaPagamento: "pix" }),
  s("2026-12-07", "Comida", "Alimentação", 650, { formaPagamento: "pix" }),
  s("2026-12-07", "Uber", "Transporte", 387, { formaPagamento: "pix" }),
  s("2026-12-07", "Uber", "Transporte", 1070, { formaPagamento: "pix" }),

  // Sem data informada: o app pede a data ao usuário.
  { tipo: "investimento", data: null, descricao: "Investimento", valorCentavos: 6390, categoria: null },
];

export const SEED_DEZEMBRO: Movimento[] = linhas.map((l, i) => ({ id: `seed-${i + 1}`, ...l }));
