// Tipos compartilhados entre servidor e navegador.
import type { ModoCartao, Movimento, Origem } from "@/lib/financas/tipos";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import type { Atalho } from "@/lib/financas/atalhos";
import type { Anexo, TipoVinculo } from "@/lib/anexos";

export interface Perfil {
  id: string;
  nome: string | null;
  modo_cartao: ModoCartao;
  apagar_originais: boolean;
  onboarding_ok: boolean;
  cartao_dia_fechamento: number | null;
  cartao_dia_vencimento: number | null;
  empresa_atual_id: string | null;
}

export type Papel = "admin" | "editor" | "visualizador";
export type StatusLancamento = "pendente" | "em_revisao" | "aprovado" | "pago" | "cancelado";
export type Prioridade = "baixa" | "media" | "alta" | "urgente";

export interface Empresa {
  id: string;
  nome: string;
  documento: string | null;
  logo_url: string | null;
  moeda: string;
  plano_id: string;
  assinatura_status: string;
}

/** Pessoa da equipe (membro da empresa atual). */
export interface Membro {
  id: string; // usuario_id
  nome: string;
  papel: Papel;
  cargo: string | null;
  eu: boolean;
}

/** Centro de custo ou empreendimento: duas listas com o mesmo formato. */
export interface Agrupador {
  id: string;
  nome: string;
  codigo: string | null;
  arquivado: boolean;
}

export interface Categoria {
  id: string;
  nome: string;
  cor: string;
  icone: string;
  arquivada: boolean;
  usos: number;
}

export type TipoPessoa = "cliente" | "fornecedor" | "ambos" | "outro";

/** Cliente, fornecedor ou qualquer pessoa que aparece nos lançamentos. */
export interface Pessoa {
  id: string;
  nome: string;
  tipo: TipoPessoa;
}

/** Empresa (PJ) ou pessoa (PF) dona de contas bancárias. */
export interface Titular {
  id: string;
  nome: string;
  tipo: "pf" | "pj";
  arquivado: boolean;
}

export interface Conta {
  id: string;
  nome: string;
  tipo: "corrente" | "cartao" | "carteira" | "investimento";
  titularId: string | null;
}

/** Conta com o saldo calculado pelo banco de dados (só o que foi pago, até hoje). */
export interface ContaComSaldo extends Conta {
  saldo: number;
  movimentos: number;
  /** Quanto a conta tinha no começo do dia; data null: ainda não informado. */
  saldoInicial: { centavos: number; data: string | null };
  /** Último saldo que veio num extrato, e quanto o site calculava naquele dia */
  banco: { saldo: number; data: string; saldoNoDia: number } | null;
  /** Itens do extrato ainda sem lançamento */
  aConferir: number;
}

export interface ItemExtrato {
  id: string;
  data: string;
  /** com sinal: positivo entrou */
  valorCentavos: number;
  descricao: string;
  ignorado: boolean;
  transacao: TransacaoVista | null;
}

export interface Extrato {
  id: string;
  nomeArquivo: string;
  contaBanco: string | null;
  inicio: string;
  fim: string;
  /** "ofx", "csv" ou o nome do provedor bancário */
  origem: string;
  saldo: { centavos: number; data: string } | null;
  criadoEm: string;
}

/** Uma importação de arquivo ou sincronização com o provedor. */
export interface Sincronizacao {
  id: string;
  contaNome: string;
  origem: string;
  iniciadaEm: string;
  terminadaEm: string;
  situacao: "concluida" | "com_erros" | "falhou";
  importadas: number;
  ignoradas: number;
  comErro: number;
  erros: { linha: number; motivo: string }[];
  mensagem: string | null;
  periodo: { inicio: string; fim: string } | null;
}

export interface TransacaoVista extends Movimento {
  origem: Origem;
  hora: string | null;
  categoriaId: string | null;
  categoriaCor: string | null;
  categoriaIcone: string | null;
  pessoaId: string | null;
  contaNome: string | null;
  contaDestinoId: string | null;
  observacao: string | null;
  criadoEm: string;
  status: StatusLancamento;
  prioridade: Prioridade;
  responsavelId: string | null;
  vencimento: string | null;
  centroCustoId: string | null;
  empreendimentoId: string | null;
  /** Alguém comparou com o comprovante e marcou como certo */
  conferido: boolean;
  /** Quantos arquivos anexados */
  anexos: number;
}

/** Anexo na tela Documentos, com o lançamento dele (null: o lançamento foi excluído). */
export interface Documento extends Anexo {
  /** Cadastro a que pertence, quando não é um lançamento */
  registro: { tipo: Exclude<TipoVinculo, "transacao">; id: string; nome: string } | null;
  transacao: TransacaoVista | null;
}

export interface DadosApp {
  perfil: Perfil;
  email: string | null;
  empresa: Empresa;
  /** Empresas de que o usuário participa (para o seletor). */
  empresas: { id: string; nome: string; papel: Papel }[];
  papel: Papel;
  equipe: Membro[];
  /** Com os arquivados (o nome ainda aparece em lançamentos antigos). */
  centrosCusto: Agrupador[];
  empreendimentos: Agrupador[];
  /** Contadores das filas da navegação lateral */
  /** vencidos: contas com vencimento que já passou e ainda não pagas (contador no ícone do app). */
  contagens: { revisao: number; meus: number; espera: number; vencidos: number };
  categorias: Categoria[];
  pessoas: Pessoa[];
  contas: Conta[];
  /** Com os arquivados (o nome ainda aparece em contas e filtros antigos). */
  titulares: Titular[];
  regras: RegraCategorizacao[];
  /** O que mais se repete nos lançamentos recentes (atalhos do "Novo lançamento"). */
  atalhos: Atalho[];
  /** Chave Pix do usuário para cobrar (só ele vê). */
  pix: PixRecebedor | null;
  /** Mostra a tela Bancos (há um provedor de verdade, ou o simulado está liberado). */
  bancos: boolean;
  /** Perguntas abertas podem ir para a IA da Anthropic (há chave configurada). */
  ia: boolean;
}

export interface PixRecebedor {
  chave: string;
  nome: string;
  cidade: string;
}
