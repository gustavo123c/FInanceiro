// Tipos compartilhados entre servidor e navegador.
import type { ModoCartao, Movimento, Origem } from "@/lib/financas/tipos";
import type { RegraCategorizacao } from "@/lib/financas/categorias";

export interface Perfil {
  id: string;
  nome: string | null;
  modo_cartao: ModoCartao;
  apagar_originais: boolean;
  onboarding_ok: boolean;
  cartao_dia_fechamento: number | null;
  cartao_dia_vencimento: number | null;
}

export interface Categoria {
  id: string;
  nome: string;
  cor: string;
  icone: string;
  arquivada: boolean;
  usos: number;
}

export interface Pessoa {
  id: string;
  nome: string;
}

export interface Conta {
  id: string;
  nome: string;
  tipo: "corrente" | "cartao" | "carteira" | "investimento";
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
}

export interface DadosApp {
  perfil: Perfil;
  email: string | null;
  categorias: Categoria[];
  pessoas: Pessoa[];
  contas: Conta[];
  regras: RegraCategorizacao[];
}
