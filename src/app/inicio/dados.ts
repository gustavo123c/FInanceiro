// Dados inventados da página inicial. As contas são feitas pelas mesmas funções que o site usa por dentro.
import { CATEGORIAS_PADRAO, sugerirCategoria } from "@/lib/financas/categorias";
import { projetarMes, type RecorrenciaBase } from "@/lib/financas/projecao";

export type Linha = { id: string; dia: string; descricao: string; categoria: string; valor: number; saldo: number };

const comSaldo = (inicial: number, linhas: Omit<Linha, "saldo">[]) => {
  let saldo = inicial;
  // Escritas da mais antiga para a mais nova; na tela a mais nova fica em cima.
  return linhas.map((l) => ({ ...l, saldo: (saldo += l.valor) })).reverse();
};

export const LINHAS_INICIAIS: Linha[] = comSaldo(41230, [
  { id: "a", dia: "Há 9 dias", descricao: "Salário", categoria: "Entrada", valor: 320000 },
  { id: "b", dia: "Há 6 dias", descricao: "Aluguel", categoria: "Moradia", valor: -115000 },
  { id: "c", dia: "Há 4 dias", descricao: "Mercado", categoria: "Alimentação", valor: -18740 },
  { id: "d", dia: "Há 3 dias", descricao: "Academia", categoria: "Assinaturas", valor: -8990 },
  { id: "e", dia: "Ontem", descricao: "Farmácia", categoria: "Saúde", valor: -4290 },
]);

const cor = (nome: string) => CATEGORIAS_PADRAO.find((c) => c.nome === nome)?.cor ?? "currentColor";

/** Como o banco escreve. A categoria de cada linha sai de `sugerirCategoria`, não foi escolhida à mão. */
export const EXTRATO = (
  [
    ["COMPRA DEB UBER TRIP", 2450],
    ["IFOOD *PIZZARIA", 5490],
    ["PAG BOLETO ENEL", 14237],
    ["SUPERMERCADO DA PRACA", 18740],
    ["SPOTIFY BR", 2390],
    ["POSTO AVENIDA 0432", 15000],
    ["99 CORRIDA", 1820],
    ["DROGARIA CENTRAL", 3680],
    ["PADARIA ESTRELA", 1430],
    ["NETFLIX.COM", 4490],
  ] as const
).map(([texto, valor]) => {
  const categoria = sugerirCategoria(texto) ?? "Outros";
  return { texto, valor, categoria, cor: cor(categoria) };
});

export const GRUPOS = [...new Set(EXTRATO.map((l) => l.categoria))]
  .map((nome) => ({ nome, cor: cor(nome), total: EXTRATO.filter((l) => l.categoria === nome).reduce((s, l) => s + l.valor, 0) }))
  .sort((a, b) => b.total - a.total);

export const TOTAL_EXTRATO = GRUPOS.reduce((s, g) => s + g.total, 0);

// Um mês de exemplo, parado no dia 14.
export const HOJE = 14;
const GASTO_DO_DIA = [38, 64, 22, 51, 87, 143, 30, 26, 58, 72, 44, 95, 118, 37].map((v) => v * 100);
const JA_CAIU: Record<number, [string, number]> = { 5: ["Salário", 320000], 8: ["Aluguel", -115000], 10: ["Cartão", -64000] };
const saldoAteDia = GASTO_DO_DIA.reduce<number[]>((s, gasto, i) => [...s, (s[i - 1] ?? 41230) - gasto + (JA_CAIU[i + 1]?.[1] ?? 0)], []);
const conta = (descricao: string, dia: number, valorCentavos: number): RecorrenciaBase => ({
  descricao,
  tipo: "saida",
  valorCentavos,
  frequencia: "mensal",
  proximaData: `2026-12-${dia}`,
  dia,
  ativa: true,
});

const projecao = projetarMes({
  mes: "2026-12",
  hoje: `2026-12-${HOJE}`,
  saldoAteDia,
  gastoAindaPrevisto: 128000,
  recorrencias: [conta("Internet", 15, 9990), conta("Energia", 20, 14237), conta("Faculdade", 26, 42000)],
});

/** O primeiro dia em que o saldo fica negativo, como o aviso da Visão geral. */
export const DIA_NEGATIVO = projecao?.primeiroNegativo?.dia ?? null;

export const MES = (projecao?.dias ?? []).map((d) => ({
  dia: d.dia,
  saldo: d.saldo,
  real: d.real,
  evento: d.eventos[0]?.descricao ?? JA_CAIU[d.dia]?.[0] ?? null,
}));
