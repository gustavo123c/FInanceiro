// Regras de categoria: padronizar nomes e sugerir pela descrição. As palavras de cada uma ficam em categorias-lista.ts.
import { CATEGORIA_PESSOAS, CATEGORIAS_COMUNS, CATEGORIAS_PADRAO, SINONIMOS } from "./categorias-lista";
import { nomeNoBanco, pistasDoNome } from "./nome-no-banco";
import { normalizar } from "./texto";

export { CATEGORIA_CARTAO, CATEGORIA_OUTROS, CATEGORIA_PESSOAS, CATEGORIAS_PADRAO, type CategoriaPadrao } from "./categorias-lista";

/**
 * Padroniza um nome de categoria vindo da IA, de um extrato ou do usuário,
 * para o nome canônico entre as categorias existentes. Ex.: "Cartão" → "Cartão de crédito".
 */
export function padronizarCategoria(nome: string | null | undefined, existentes: string[]): string | null {
  if (!nome) return null;
  const n = normalizar(nome);
  const porNome = existentes.find((c) => normalizar(c) === n);
  if (porNome) return porNome;
  const sinonimo = SINONIMOS[n];
  if (sinonimo) {
    const existe = existentes.find((c) => normalizar(c) === normalizar(sinonimo));
    if (existe) return existe;
  }
  return null;
}

/**
 * A sugestão ("Moradia") entre as categorias que a pessoa tem. Quem trocou o nome para "Casa" continua recebendo a sugestão.
 * Com duas possíveis ("Comida" e "Mercado"), não escolhe.
 */
export function categoriaDaLista(sugerida: string | null, existentes: string[]): string | null {
  const direta = padronizarCategoria(sugerida, existentes);
  if (direta || !sugerida) return direta;
  const parecidas = existentes.filter((c) => SINONIMOS[normalizar(c)] === sugerida);
  return parecidas.length === 1 ? parecidas[0] : null;
}

export interface RegraCategorizacao {
  padrao: string; // descrição normalizada
  categoria: string;
}

/** "2 cafés" e "camisetas" valem como "café" e "camiseta". */
const singular = (t: string) => t.replace(/([a-z]{4,})s\b/g, "$1");
function contemPalavra(texto: string, palavra: string): boolean {
  return ` ${singular(texto)} `.includes(` ${singular(palavra)} `);
}

/** Nomes largos demais para reconhecer sozinhos: "casa de carnes" não é da casa. */
const NOMES_LARGOS = /^(casa|outros?|outras?|geral|gerais|diversos?|pessoal|pessoais|loja|gastos?|contas?|dia a dia)$/;

/** Quem criou "Academia" e escreve "academia 90" espera a categoria dela. O que o site aprendeu com a pessoa vale mais. */
export function comNomesDasCategorias(regras: RegraCategorizacao[], nomes: string[]): RegraCategorizacao[] {
  const prontas = new Set(CATEGORIAS_PADRAO.map((c) => normalizar(c.nome)));
  return [
    ...regras,
    ...nomes
      .map((nome) => ({ padrao: normalizar(nome), categoria: nome }))
      .filter((r) => r.padrao.length > 2 && !prontas.has(r.padrao) && !NOMES_LARGOS.test(r.padrao)),
  ];
}

/**
 * Sugere a categoria de uma descrição. Ordem:
 * 1) regras aprendidas do usuário (ele já corrigiu essa descrição antes);
 * 2) palavras-chave das categorias padrão.
 */
export function sugerirCategoria(descricao: string, regras: RegraCategorizacao[] = []): string | null {
  const d = normalizar(descricao);
  if (!d) return null;
  const regraExata = regras.find((r) => r.padrao === d);
  if (regraExata) return regraExata.categoria;
  const regraContida = regras.filter((r) => r.padrao && contemPalavra(d, r.padrao)).sort((a, b) => b.padrao.length - a.padrao.length)[0];
  if (regraContida) return regraContida.categoria;

  // Texto de banco: só o nome de quem recebeu diz do que foi a compra.
  const doBanco = nomeNoBanco(descricao);
  const pistas = doBanco && pistasDoNome(doBanco);

  // "MERCADO PAGO *LOJA": quem recebeu vem depois; o meio de pagamento não é um mercado.
  const semMeio = (pistas?.texto ?? d)
    .replace(/\bmercado ?pago\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let melhor: { nome: string; tam: number } | null = null;
  for (const c of [...CATEGORIAS_PADRAO, ...CATEGORIAS_COMUNS]) {
    for (const p of c.palavras) {
      if (pistas?.ignorar.has(p)) continue;
      if (contemPalavra(semMeio, p) && (!melhor || p.length > melhor.tam)) melhor = { nome: c.nome, tam: p.length };
    }
  }
  if (melhor) return melhor.nome;
  if (pistas?.cortada) {
    const inicio = pistas.cortada;
    const inteira = CATEGORIAS_PADRAO.find((c) => c.palavras.some((p) => p.startsWith(inicio)));
    if (inteira) return inteira.nome;
  }
  return pistas?.pessoa ? CATEGORIA_PESSOAS : null;
}

export function ehPagamentoDeFatura(descricao: string): boolean {
  const d = normalizar(descricao);
  return /\bfatura\b/.test(d) || /pagamento (do )?cartao/.test(d);
}
