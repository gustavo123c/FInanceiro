// Única fonte das regras financeiras. Lista, início, dashboard e exportação usam estas funções.
import type { ModoCartao, Movimento } from "./tipos";
import { CATEGORIA_OUTROS } from "./categorias";
import { capitalizar, chaveDuplicata, normalizar } from "./texto";

export interface Resumo {
  entradas: number; // centavos
  saidas: number;
  investido: number;
  saldo: number; // entradas − saídas − investimentos
  /** Pagamentos de fatura ignorados porque o modo é "por compra". */
  faturasIgnoradas: number;
  reembolsos: number;
  porCategoria: { categoria: string; total: number }[];
}

/** O pagamento da fatura conta como gasto? Só no modo "só pela fatura". */
export function contaComoSaida(m: Movimento, modo: ModoCartao): boolean {
  if (m.tipo !== "saida") return false;
  if (m.ehPagamentoFatura && modo === "por_compra") return false; // vira transferência
  return true;
}

export function ehReembolso(m: Movimento): boolean {
  return m.tipo === "entrada" && !!m.reembolsoDeId;
}

/** Filtra movimentos com data dentro de [inicio, fim] (inclusive). Sem data fica de fora. */
export function filtrarPeriodo(movs: Movimento[], inicio: string, fim: string): Movimento[] {
  return movs.filter((m) => m.data !== null && m.data >= inicio && m.data <= fim);
}

export function calcularResumo(movs: Movimento[], modo: ModoCartao): Resumo {
  let entradas = 0;
  let saidas = 0;
  let investido = 0;
  let faturasIgnoradas = 0;
  let reembolsos = 0;
  const cat = new Map<string, number>();
  const porId = new Map(movs.map((m) => [m.id, m]));

  for (const m of movs) {
    if (!Number.isInteger(m.valorCentavos) || m.valorCentavos < 0) {
      throw new Error(`valor inválido na transação ${m.id}`);
    }
    switch (m.tipo) {
      case "entrada":
        if (ehReembolso(m)) {
          // Reembolso abate o gasto (e a categoria dele) em vez de contar como renda.
          reembolsos += m.valorCentavos;
          saidas -= m.valorCentavos;
          const gasto = porId.get(m.reembolsoDeId!);
          const c = gasto?.categoria || CATEGORIA_OUTROS;
          cat.set(c, (cat.get(c) ?? 0) - m.valorCentavos);
        } else {
          entradas += m.valorCentavos;
        }
        break;
      case "saida":
        if (!contaComoSaida(m, modo)) {
          faturasIgnoradas += m.valorCentavos;
          break;
        }
        saidas += m.valorCentavos;
        {
          const c = m.categoria || CATEGORIA_OUTROS;
          cat.set(c, (cat.get(c) ?? 0) + m.valorCentavos);
        }
        break;
      case "investimento":
        investido += m.valorCentavos;
        break;
      case "transferencia":
        break; // entre contas próprias: não infla nada
    }
  }

  const porCategoria = [...cat.entries()]
    .filter(([, total]) => total > 0)
    .map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria, "pt-BR"));

  return {
    entradas,
    saidas,
    investido,
    saldo: entradas - saidas - investido,
    faturasIgnoradas,
    reembolsos,
    porCategoria,
  };
}

export interface ResultadoGrupo extends Pick<Resumo, "entradas" | "saidas" | "investido" | "saldo"> {
  /** null = lançamentos sem grupo */
  id: string | null;
}

/** Resultado de cada grupo (empreendimento, centro de custo). A soma dos grupos é igual ao resumo geral. */
export function resultadoPorGrupo<T extends Movimento>(movs: T[], grupo: (m: T) => string | null, modo: ModoCartao): ResultadoGrupo[] {
  const grupos = new Map<string | null, T[]>();
  for (const m of movs) {
    const g = grupo(m);
    const lista = grupos.get(g);
    if (lista) lista.push(m);
    else grupos.set(g, [m]);
  }
  const volume = (g: ResultadoGrupo) => g.entradas + Math.abs(g.saidas) + g.investido;
  return [...grupos]
    .map(([id, itens]) => {
      const { entradas, saidas, investido, saldo } = calcularResumo(itens, modo);
      return { id, entradas, saidas, investido, saldo };
    })
    .filter((g) => volume(g) > 0)
    .sort((a, b) => Number(a.id === null) - Number(b.id === null) || volume(b) - volume(a));
}

export interface Estabelecimento {
  nome: string;
  quantidade: number;
  total: number;
  media: number; // centavos, arredondado
}

/** Agrupa as saídas pela descrição: "Uber: 6 corridas, R$ 118,80". */
export function topEstabelecimentos(movs: Movimento[], modo: ModoCartao): Estabelecimento[] {
  const grupos = new Map<string, { nome: string; quantidade: number; total: number }>();
  for (const m of movs) {
    if (!contaComoSaida(m, modo) || m.pessoa) continue;
    const chave = normalizar(m.descricao);
    const g = grupos.get(chave) ?? { nome: m.descricao.trim(), quantidade: 0, total: 0 };
    g.quantidade += 1;
    g.total += m.valorCentavos;
    grupos.set(chave, g);
  }
  return [...grupos.values()].map((g) => ({ ...g, media: Math.round(g.total / g.quantidade) })).sort((a, b) => b.total - a.total);
}

export function maioresGastos(movs: Movimento[], modo: ModoCartao, n = 5): Movimento[] {
  return movs
    .filter((m) => contaComoSaida(m, modo))
    .sort((a, b) => b.valorCentavos - a.valorCentavos)
    .slice(0, n);
}

export interface TotalPessoa {
  pessoa: string;
  enviado: number;
  recebido: number;
  saldo: number; // recebido − enviado
}

export function totaisPorPessoa(movs: Movimento[]): TotalPessoa[] {
  const mapa = new Map<string, TotalPessoa>();
  for (const m of movs) {
    if (!m.pessoa) continue;
    const chave = normalizar(m.pessoa);
    const t = mapa.get(chave) ?? { pessoa: capitalizar(m.pessoa), enviado: 0, recebido: 0, saldo: 0 };
    if (m.tipo === "saida") t.enviado += m.valorCentavos;
    else if (m.tipo === "entrada") t.recebido += m.valorCentavos;
    else continue;
    t.saldo = t.recebido - t.enviado;
    mapa.set(chave, t);
  }
  return [...mapa.values()].sort((a, b) => b.enviado + b.recebido - (a.enviado + a.recebido));
}

/**
 * Risco de contar o cartão em dobro: no modo "só pela fatura" o usuário lançou
 * compras no crédito E o pagamento da fatura no mesmo período.
 */
export function riscoCartaoEmDobro(movs: Movimento[], modo: ModoCartao): boolean {
  if (modo !== "so_fatura") return false;
  const temFatura = movs.some((m) => m.tipo === "saida" && m.ehPagamentoFatura);
  const temCompraCredito = movs.some((m) => m.tipo === "saida" && !m.ehPagamentoFatura && m.formaPagamento === "credito");
  return temFatura && temCompraCredito;
}

/** Devolve os ids de `novos` que já existem em `existentes` (mesma data, valor, descrição e conta). */
export function possiveisDuplicatas(novos: Movimento[], existentes: Movimento[]): Set<string> {
  const chaves = new Set(existentes.map(chaveDuplicata));
  return new Set(novos.filter((n) => chaves.has(chaveDuplicata(n))).map((n) => n.id));
}
