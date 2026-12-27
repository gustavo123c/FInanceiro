// Rótulos do fluxo de equipe e leitura do log de auditoria (puro: servidor e navegador).
import type { Agrupador, Papel, Prioridade, StatusLancamento } from "./tipos-app";
import { formatarBRL } from "./financas/dinheiro";
import { documentoOculto } from "./financas/documento";
import { FORMAS_PAGAMENTO, type FormaPagamento } from "./financas/tipos";

export const STATUS: Record<StatusLancamento, { rotulo: string; tom: "neutro" | "info" | "alerta" | "ok" | "apagado" }> = {
  pendente: { rotulo: "Pendente", tom: "alerta" },
  em_revisao: { rotulo: "Em revisão", tom: "info" },
  aprovado: { rotulo: "Aprovado", tom: "neutro" },
  pago: { rotulo: "Pago", tom: "ok" },
  cancelado: { rotulo: "Cancelado", tom: "apagado" },
};
export const ORDEM_STATUS: StatusLancamento[] = ["pendente", "em_revisao", "aprovado", "pago", "cancelado"];

export const PRIORIDADE: Record<Prioridade, { rotulo: string; nivel: number }> = {
  urgente: { rotulo: "Urgente", nivel: 4 },
  alta: { rotulo: "Alta", nivel: 3 },
  media: { rotulo: "Média", nivel: 2 },
  baixa: { rotulo: "Baixa", nivel: 1 },
};
export const ORDEM_PRIORIDADE: Prioridade[] = ["urgente", "alta", "media", "baixa"];

export const PAPEIS: Record<Papel, { rotulo: string; descricao: string }> = {
  admin: { rotulo: "Administrador", descricao: "Tudo, inclusive equipe, empresa e histórico de alterações." },
  editor: { rotulo: "Financeiro", descricao: "Lança, edita, aprova, importa extratos e concilia." },
  visualizador: { rotulo: "Consulta", descricao: "Vê e exporta tudo. Não altera nada." },
};

const CAMPOS: Record<string, string> = {
  status: "Status",
  prioridade: "Prioridade",
  responsavel_id: "Responsável",
  valor_centavos: "Valor",
  data: "Data",
  vencimento: "Vencimento",
  descricao: "Descrição",
  categoria_id: "Categoria",
  centro_custo_id: "Centro de custo",
  empreendimento_id: "Empreendimento",
  conta_id: "Conta",
  conta_destino_id: "Conta de destino",
  pessoa_id: "Pessoa",
  forma_pagamento: "Forma de pagamento",
  observacao: "Nota",
  categoria: "Tipo de documento",
  transacao_id: "Lançamento",
  tipo: "Tipo",
  nome: "Nome",
  papel: "Papel",
  cargo: "Cargo",
  arquivada: "Arquivada",
  arquivado: "Arquivado",
  hora: "Hora",
  saldo_inicial_centavos: "Saldo inicial",
  saldo_inicial_data: "Data do saldo inicial",
  nome_arquivo: "Arquivo",
  eh_pagamento_fatura: "Pagamento de fatura",
  conferido: "Conferido",
  titular_id: "Titular",
  final_conta: "Final da conta",
  conexao_id: "Conexão bancária",
  documento: "CPF ou CNPJ",
  email: "E-mail",
  telefone: "Telefone",
  codigo: "Código",
  dia_vencimento: "Dia do vencimento",
  ignorado: "Ignorado na conciliação",
  cancelado_em: "Cancelado em",
  situacao: "Situação",
  instituicao: "Instituição",
};

const TIPOS: Record<string, string> = {
  entrada: "Entrada",
  saida: "Gasto",
  investimento: "Investimento",
  transferencia: "Transferência",
  corrente: "Conta corrente",
  cartao: "Cartão",
  carteira: "Carteira",
  pf: "Pessoa física",
  pj: "Pessoa jurídica",
  cliente: "Cliente",
  fornecedor: "Fornecedor",
  ambos: "Cliente e fornecedor",
  outro: "Outro",
};

export interface Mudanca {
  campo: string;
  /** coluna original, para o navegador trocar ids por nomes */
  coluna: string;
  de: string | null;
  para: string | null;
}

function legivel(coluna: string, v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (coluna === "status") return STATUS[v as StatusLancamento]?.rotulo ?? String(v);
  if (coluna === "prioridade") return PRIORIDADE[v as Prioridade]?.rotulo ?? String(v);
  if (coluna === "papel") return PAPEIS[v as Papel]?.rotulo ?? String(v);
  if (coluna === "forma_pagamento") return FORMAS_PAGAMENTO[v as FormaPagamento] ?? String(v);
  if (coluna === "tipo") return TIPOS[String(v)] ?? String(v);
  if (coluna === "valor_centavos" || coluna === "saldo_inicial_centavos") return formatarBRL(Number(v));
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (coluna === "documento") return documentoOculto(String(v));
  if (coluna === "cancelado_em") return new Date(String(v)).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v).split("-").reverse().join("/");
  return String(v);
}

/** Transforma o par antes/depois da auditoria em mudanças legíveis, só nos campos conhecidos. */
export function descreverMudancas(antes: Record<string, unknown>, depois: Record<string, unknown>): Mudanca[] {
  const colunas = [...new Set([...Object.keys(antes), ...Object.keys(depois)])].filter((c) => c in CAMPOS && (antes[c] ?? null) !== (depois[c] ?? null));
  return colunas.map((c) => ({ campo: CAMPOS[c], coluna: c, de: legivel(c, antes[c]), para: legivel(c, depois[c]) }));
}

/** "OBR-01 · Obra Vila Nova (arquivado)" */
export const nomeAgrupador = (a: Agrupador) => `${a.codigo ? `${a.codigo} · ` : ""}${a.nome}${a.arquivado ? " (arquivado)" : ""}`;

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return ((partes[0][0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

/** Cor estável por pessoa (mesmo nome → mesma cor), escolhida entre tons sóbrios. */
export function corDoAvatar(id: string): string {
  const tons = ["#5768e6", "#0c8275", "#b85b1c", "#8457ea", "#ca4276", "#2778b5", "#657e1c", "#a0662d"]; // todos com contraste de 4,5 com o branco
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tons[h % tons.length];
}
