// Provedor simulado: devolve dados inventados, sempre os mesmos para a mesma conta e o mesmo dia. Não acessa a internet.
import { diaDaSemana, hojeISO, somarDias } from "../financas/datas";
import { ErroProvedor, type ContaBancaria, type ProvedorBancario, type TransacaoDoBanco } from "./tipos";

/** Primeiro dia com movimento nas contas simuladas. */
export const INICIO_SIMULADO = "2026-07-01";
export const POR_PAGINA = 25;

interface Banco {
  id: string;
  nome: string;
  contas: (ContaBancaria & { saldoInicial: number })[];
  foraDoAr?: boolean;
}

const BANCOS: Banco[] = [
  {
    id: "aurora",
    nome: "Banco Aurora (simulado)",
    contas: [
      { id: "aurora-cc", nome: "Conta corrente", tipo: "corrente", final: "1001", saldoInicial: 48_000_00 },
      { id: "aurora-inv", nome: "Aplicação automática", tipo: "investimento", final: "1002", saldoInicial: 120_000_00 },
    ],
  },
  {
    id: "horizonte",
    nome: "Cooperativa Horizonte (simulada)",
    contas: [{ id: "horizonte-cc", nome: "Conta corrente", tipo: "corrente", final: "2001", saldoInicial: 15_500_00 }],
  },
  {
    // Para ver como o site se comporta quando o banco não responde.
    id: "instavel",
    nome: "Banco Instável (simulado, sempre falha)",
    contas: [{ id: "instavel-cc", nome: "Conta corrente", tipo: "corrente", final: "3001", saldoInicial: 1_000_00 }],
    foraDoAr: true,
  },
];

/** Número de 0 a 1 que depende só do texto (FNV-1a com mistura final). */
function sorteio(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 2 ** 32;
}

const SAIDAS: [descricao: string, minimo: number, maximo: number][] = [
  ["PIX ENVIADO Fornecedor Exemplo", 150_00, 2_400_00],
  ["COMPRA DEBITO Papelaria Modelo", 18_00, 320_00],
  ["PAGTO BOLETO Energia Exemplo", 280_00, 900_00],
  ["COMPRA DEBITO Posto Amostra", 90_00, 350_00],
];
const ENTRADAS: [string, number, number][] = [
  ["PIX RECEBIDO Cliente Exemplo", 800_00, 6_500_00],
  ["TED RECEBIDA Cliente Modelo", 1_500_00, 9_000_00],
];

function doDia(conta: ContaBancaria, dia: string): TransacaoDoBanco[] {
  const itens: [string, number][] = [];
  const s = (x: string) => sorteio(`${conta.id}|${dia}|${x}`);
  const escolher = (lista: typeof SAIDAS, x: string, sinal: 1 | -1) => {
    const [descricao, min, max] = lista[Math.floor(s(`${x}q`) * lista.length)];
    itens.push([descricao, sinal * (min + Math.floor(s(`${x}v`) * (max - min)))]);
  };
  if (conta.tipo === "investimento") {
    if (dia.endsWith("-01")) itens.push(["RENDIMENTO APLICACAO", 600_00 + Math.floor(s("r") * 300_00)]);
  } else {
    const semana = diaDaSemana(dia);
    if (semana !== 0 && semana !== 6) {
      if (s("a") < 0.55) escolher(SAIDAS, "a", -1);
      if (s("b") < 0.25) escolher(SAIDAS, "b", -1);
      if (s("c") < 0.22) escolher(ENTRADAS, "c", 1);
    }
    if (dia.endsWith("-05")) itens.push(["TARIFA PACOTE DE SERVICOS", -49_90]);
    // Duas transações iguais e legítimas no mesmo dia: têm códigos diferentes e não podem virar uma só.
    if (dia.endsWith("-10")) itens.push(["TARIFA PIX", -1_50], ["TARIFA PIX", -1_50]);
  }
  return itens.map(([descricao, valorCentavos], i) => ({ id: `${conta.id}-${dia.replaceAll("-", "")}-${i + 1}`, data: dia, valorCentavos, descricao }));
}

function entre(conta: ContaBancaria, de: string, ate: string): TransacaoDoBanco[] {
  const itens: TransacaoDoBanco[] = [];
  for (let dia = de > INICIO_SIMULADO ? de : INICIO_SIMULADO; dia <= ate; dia = somarDias(dia, 1)) itens.push(...doDia(conta, dia));
  return itens;
}

export function criarProvedorSimulado(hoje: () => string = hojeISO): ProvedorBancario {
  const abertas = (externoId: string) => {
    const banco = BANCOS.find((b) => externoId.startsWith(`sim-${b.id}-`));
    if (!banco) throw new ErroProvedor("Essa conexão não existe mais. Desconecte e conecte de novo.");
    return banco;
  };
  const acharConta = (externoId: string, contaId: string) => {
    const banco = abertas(externoId);
    const conta = banco.contas.find((c) => c.id === contaId);
    if (!conta) throw new ErroProvedor("O banco não encontrou essa conta.");
    if (banco.foraDoAr) throw new ErroProvedor("O banco não respondeu. Tente de novo mais tarde.");
    return conta;
  };
  return {
    id: "simulado",
    nome: "Banco simulado",
    simulado: true,
    async instituicoes() {
      return BANCOS.map(({ id, nome }) => ({ id, nome }));
    },
    async conectar(instituicaoId) {
      const banco = BANCOS.find((b) => b.id === instituicaoId);
      if (!banco) throw new ErroProvedor("Essa instituição não está disponível.");
      return { externoId: `sim-${banco.id}-${crypto.randomUUID()}`, instituicao: banco.nome };
    },
    async contas(externoId) {
      return abertas(externoId).contas.map(({ id, nome, tipo, final }) => ({ id, nome, tipo, final }));
    },
    async saldo(externoId, contaId) {
      const conta = acharConta(externoId, contaId);
      const data = hoje();
      return { data, centavos: entre(conta, INICIO_SIMULADO, data).reduce((s, t) => s + (t.valorCentavos ?? 0), conta.saldoInicial) };
    },
    async transacoes(externoId, contaId, { de, ate, cursor }) {
      const conta = acharConta(externoId, contaId);
      const ultimo = ate < hoje() ? ate : hoje();
      const todas = entre(conta, de, ultimo);
      const inicio = cursor ? Number(cursor) : 0;
      if (!Number.isInteger(inicio) || inicio < 0) throw new ErroProvedor("O banco não reconheceu essa página.");
      const fim = inicio + POR_PAGINA;
      return { itens: todas.slice(inicio, fim), proximo: fim < todas.length ? String(fim) : null };
    },
    async desconectar() {
      // Nada a desfazer: a conexão simulada não guarda nada fora do Saldo.
    },
  };
}
