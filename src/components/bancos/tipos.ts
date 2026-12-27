import type { ContaBancaria } from "@/lib/bancos/tipos";

export interface ContaDaConexao extends ContaBancaria {
  saldo: { centavos: number; data: string } | null;
  /** Conta do Saldo ligada a ela */
  ligada: { id: string; nome: string } | null;
}
export interface ConexaoVista {
  id: string;
  instituicao: string;
  simulado: boolean;
  contas: ContaDaConexao[];
  erro: string | null;
  ultima: string | null;
  /** Quando o provedor leu o banco, e de quanto em quanto tempo ele lê */
  lidoEm: string | null;
  ritmo: string | null;
  /** Gastos novos viram lançamento sem esperar a conciliação */
  lancaSozinho: boolean;
}
