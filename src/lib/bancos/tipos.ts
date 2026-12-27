// Contrato de um provedor bancário. Para ligar um provedor de verdade: escrever outro arquivo com esta interface
// e incluí-lo em indice.ts. As telas, a importação e a conciliação só conhecem este contrato.

export interface Instituicao {
  id: string;
  nome: string;
}

export interface ContaBancaria {
  /** Código estável da conta no provedor, o mesmo depois de desconectar e conectar de novo */
  id: string;
  nome: string;
  tipo: "corrente" | "cartao" | "investimento";
  /** Só o final do número. O número completo nunca chega ao Saldo. */
  final: string;
}

/** Como o provedor manda, antes de conferir e padronizar (normalizarTransacao). */
export interface TransacaoDoBanco {
  id: string;
  /** O código não é estável: reconhece a transação pela data, valor e descrição */
  idMuda?: boolean;
  data: string;
  /** centavos: positivo entrou, negativo saiu */
  valorCentavos: number | null;
  descricao: string | null;
}

export interface PaginaDeTransacoes {
  itens: TransacaoDoBanco[];
  /** Cursor da próxima página; null na última */
  proximo: string | null;
}

export interface ProvedorBancario {
  id: string;
  nome: string;
  /** Dados inventados: as telas mostram o aviso "Ambiente simulado" */
  simulado: boolean;
  /** A pessoa conecta colando o código da conexão, em vez de escolher numa lista */
  porCodigo?: boolean;
  /** Quantos dias voltar a cada sincronização, se o padrão não bastar */
  folga?: number;
  /** De quanto em quanto tempo o provedor lê o banco, em palavras. Pedir antes disso não traz nada novo. */
  ritmo?: string;
  /** Quando o provedor leu o banco pela última vez (ISO), se ele informar */
  lidoEm?(externoId: string): Promise<string | null>;
  instituicoes(): Promise<Instituicao[]>;
  /** Cria a conexão no provedor. externoId identifica a conexão nas outras chamadas. */
  conectar(instituicaoId: string): Promise<{ externoId: string; instituicao: string }>;
  contas(externoId: string): Promise<ContaBancaria[]>;
  /** null quando o banco não informa um saldo que dê para comparar (cartão) */
  saldo(externoId: string, contaId: string): Promise<{ centavos: number; data: string } | null>;
  transacoes(externoId: string, contaId: string, filtro: { de: string; ate: string; cursor?: string | null }): Promise<PaginaDeTransacoes>;
  desconectar(externoId: string): Promise<void>;
}

/** Erro com mensagem que pode aparecer na tela e no histórico. Nunca pôr nela dados da conta ou do extrato. */
export class ErroProvedor extends Error {
  override name = "ErroProvedor";
}
