// Assistente: descobre de quê a pergunta fala (categoria, pessoa, lugar ou forma de pagamento) e valores citados.
import type { Movimento } from "./tipos";
import { CATEGORIAS_PADRAO, categoriaDaLista, sugerirCategoria } from "./categorias";
import { normalizar } from "./texto";
import { removerPeriodo, trechoPeriodo } from "./assistente-periodo";

export interface Assunto {
  termo: string;
  nome: string;
  filtro: (m: Movimento) => boolean;
}

/** Palavras da própria pergunta que não são assunto, mesmo que apareçam numa descrição. */
const IGNORAR = new Set(
  (
    "gastei gasto gastos gastar quanto quantos quantas quais qual mes este esse passado com recebi entrou entrada entradas total ano semana ultimos ultimas ultimo ultima " +
    "meses hoje ontem dias dia semanas passada mas mais menos que media maior maiores vezes vez conta contas pagar paguei comprar comprei compra por para pra onde foi foram " +
    "valor reais lancamentos lancamento mostre mostra liste lista quando como estou sobrou devo deve tenho posso comparado compara cada todo todos tudo dinheiro sem nao uma das dos"
  ).split(" "),
);

const FORMAS: [string, string][] = [
  ["pix", "Pix"],
  ["debito", "débito"],
  ["credito", "crédito"],
  ["dinheiro", "dinheiro"],
  ["boleto", "boleto"],
];

/** Distância de edição com troca de letras vizinhas ("ubre" ~ "uber" = 1). */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** O que vem depois de "com/em/no…": "quanto gastei com mercado livre este mês" → "mercado livre". */
export function termoPedido(p: string): string | null {
  const t = removerPeriodo(p);
  const m = t.match(
    /\b(?:com|em|no|na|nos|nas|de)\s+(?:o\s+|a\s+|os\s+|as\s+|meu\s+|minha\s+)?([a-z0-9][a-z0-9 ]{1,30}?)(?:\s+(?:em|no|na|nos|nas|de|por|e|foi|deu)\b|$)/,
  );
  const termo = m?.[1].trim();
  return termo && !/^(total|tudo|geral|todo|media|dinheiro|medio|relacao|que|quem)\b/.test(termo) ? termo : null;
}

/** Acha o assunto ("uber", "alimentação", "Caio", "no pix") entre o que existe nos lançamentos; tolera erro de digitação e sinônimos. */
export function assunto(p: string, movs: Movimento[]): Assunto | null {
  // chave sem acento → nome como está nos lançamentos ("alimentacao" → "Alimentação")
  const candidatos = new Map<string, { nome: string; filtro: (m: Movimento) => boolean }>();
  for (const m of movs) {
    if (m.categoria) {
      const c = normalizar(m.categoria);
      if (!candidatos.has(c)) candidatos.set(c, { nome: m.categoria, filtro: (x) => !!x.categoria && normalizar(x.categoria) === c });
    }
    if (m.pessoa) {
      const c = normalizar(m.pessoa);
      if (!candidatos.has(c)) candidatos.set(c, { nome: m.pessoa, filtro: (x) => !!x.pessoa && normalizar(x.pessoa) === c });
    }
  }
  for (const campo of ["empreendimento", "centroCusto"] as const)
    for (const m of movs) {
      const nome = m[campo];
      const c = nome ? normalizar(nome) : "";
      if (nome && !candidatos.has(c)) candidatos.set(c, { nome, filtro: (x) => !!x[campo] && normalizar(x[campo]) === c });
    }
  const fortes = new Set(candidatos.keys());
  for (const m of movs) {
    for (const original of m.descricao.split(/\s+/)) {
      const palavra = normalizar(original).replace(/[^a-z0-9]/g, "");
      if ((palavra.length >= 3 || palavra === "99") && !candidatos.has(palavra) && !IGNORAR.has(palavra))
        candidatos.set(palavra, {
          nome: original.replace(/[^\p{L}\p{N}]/gu, ""),
          filtro: (x) =>
            normalizar(x.descricao)
              .split(/[^a-z0-9]+/)
              .includes(palavra),
        });
    }
  }

  // Vale o assunto citado por último (numa continuação, "e com uber?" troca o assunto anterior); empate → o mais longo.
  let melhor: string | null = null;
  let fimMelhor = -1;
  for (const c of candidatos.keys()) {
    if ((c.length < 3 && c !== "99") || (IGNORAR.has(c) && !(fortes.has(c) && c.length > 4))) continue;
    const re = new RegExp(`(^|\\s)${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`, "g");
    let fim = -1;
    for (const m of p.matchAll(re)) fim = m.index + m[0].length;
    if (fim < 0) continue;
    if (fim > fimMelhor || (fim === fimMelhor && melhor && c.length > melhor.length)) {
      melhor = c;
      fimMelhor = fim;
    }
  }
  if (melhor) return { termo: melhor, ...candidatos.get(melhor)! };

  // "no cartão": crédito ou débito.
  if (/\b(?:no|com|com o|pelo)\s+cartao\b/.test(p))
    return { termo: "no cartao", nome: "cartão", filtro: (x) => x.formaPagamento === "credito" || x.formaPagamento === "debito" };
  for (const [chave, nome] of FORMAS)
    if (new RegExp(`\\b(?:no|em|com|via|por|de)\\s+(?:o\\s+)?(?:cartao\\s+de\\s+)?${chave}\\b`).test(p))
      return { termo: `no ${chave}`, nome, filtro: (x) => x.formaPagamento === chave };

  // "comida" → Alimentação, "gasolina" → Combustível (só se a categoria existir nos lançamentos)
  const pedido = termoPedido(p);
  if (!pedido) return null;
  // Também quando a pessoa deu outro nome: "moradia" acha a categoria "Casa".
  const nomes = [...new Set(movs.flatMap((m) => m.categoria ?? []))];
  const cat = categoriaDaLista(sugerirCategoria(pedido) ?? CATEGORIAS_PADRAO.find((c) => normalizar(c.nome) === pedido)?.nome ?? null, nomes);
  if (cat && candidatos.has(normalizar(cat))) return { termo: normalizar(cat), ...candidatos.get(normalizar(cat))! };

  // "cabelo" acha o Barbeiro, mesmo que ele esteja em Lazer: vale o que o site sabe sobre os dois nomes.
  // Só nestas palavras: "netflix" não pode responder com outra assinatura.
  const familia = /^(cabelo|barba|unhas?)\b/.test(pedido) ? sugerirCategoria(pedido) : null;
  if (familia) {
    const filtro = (x: Movimento) => sugerirCategoria(x.descricao) === familia;
    const achados = [...new Set(movs.filter(filtro).map((m) => m.descricao))];
    if (achados.length) return { termo: pedido, nome: achados.length === 1 ? achados[0] : familia, filtro };
  }

  // Erro de digitação: "ubre", "alimentaçao", "mercdo"
  let perto: { c: string; d: number } | null = null;
  for (const palavra of [pedido, ...pedido.split(" ")]) {
    if (palavra.length < 3 || IGNORAR.has(palavra)) continue;
    const limite = palavra.length >= 8 ? 2 : 1;
    for (const c of candidatos.keys()) {
      if (c.length < 4 || c[0] !== palavra[0] || Math.abs(c.length - palavra.length) > limite) continue;
      const d = distancia(palavra, c);
      if (d <= limite && (!perto || d < perto.d)) perto = { c, d };
    }
  }
  return perto ? { termo: perto.c, ...candidatos.get(perto.c)! } : null;
}

/** "lazer e transporte", "uber ou ifood": todos os assuntos, na ordem. Vazio quando há um só. */
export function assuntosJuntos(p: string, movs: Movimento[]): Assunto[] {
  // "Saúde e beleza" é uma categoria só.
  if (/ (e|ou) /.test(assunto(p, movs)?.termo ?? "")) return [];
  const partes = p.split(/\s+(?:e|ou)\s+(?:com\s+|de\s+|no\s+|na\s+)?(?:o\s+|a\s+|os\s+|as\s+)?/);
  const achados = partes.map((parte, i) => assunto(i ? `com ${parte}` : parte, movs)).filter((a) => a !== null);
  const unicos = achados.filter((a, i) => achados.findIndex((b) => b.termo === a.termo) === i);
  return unicos.length > 1 ? unicos : [];
}

const RE_EXCETO =
  /\b(?:sem contar(?: com)?|nao contando(?: com)?|sem considerar|desconsiderando|descontando|tirando|exceto|(?:fora|menos)(?= (?:o|a|os|as) )|sem(?= (?:o|a|os|as|meu|minha) ))\s+(?:o\s+|a\s+|os\s+|as\s+|meu\s+|minha\s+)?(.+)$/;

/** "quanto gastei sem contar o aluguel": o que fica de fora (vazio se não existe nos gastos) e a pergunta sem esse pedaço. */
export function semContar(p: string, movs: Movimento[]): { pergunta: string; fora: Assunto[]; pedido: string } | null {
  const m = p.match(RE_EXCETO);
  if (!m) return null;
  const resto = m[1];
  const juntos = assuntosJuntos(`com ${resto}`, movs);
  const um = juntos.length ? null : assunto(`com ${resto}`, movs);
  const fora = um ? [um] : juntos;
  return { pergunta: `${p.slice(0, m.index)} ${trechoPeriodo(resto)}`.replace(/\s+/g, " ").trim(), fora, pedido: removerPeriodo(resto) };
}

/**
 * Pergunta limpa: sem acento nem pontuação. Valores em dinheiro viram "valor<centavos>"
 * ("R$ 1.500,50" → "valor150050"), porque a pontuação some e o número se perderia.
 */
export function limpar(t: string): string {
  const comValores = t
    .toLowerCase()
    .replace(/%/g, " por cento ")
    .replace(/(r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(,\d{1,2})?(?:\s*(mil|reais|real|contos?|pila)\b)?/g, (tudo, rs, inteiro, dec, unidade) => {
      if (!rs && !dec && !unidade && !inteiro.includes(".")) return tudo;
      const reais = Number(inteiro.replace(/\./g, "")) * (unidade === "mil" ? 1000 : 1);
      return `valor${reais * 100 + (dec ? Number(dec.slice(1).padEnd(2, "0")) : 0)} `;
    });
  return normalizar(comValores);
}

/** Valor citado na pergunta, em centavos ("posso gastar 200?", "gastos acima de 50 reais"). */
export function quantia(p: string): number | null {
  const v = p.match(/\bvalor(\d+)\b/);
  if (v) return Number(v[1]);
  const solto = p.match(
    /\b(?:gastar|comprar|pagar|custa|acima de|mais de|mais que|maiores que|maior que|abaixo de|menos de|menores que|menor que|de|por)\s+(?:mais\s+)?(\d+)\b(?!\s+(?:dias?|semanas?|mes|meses|anos?|vezes|de|a|ate)\b)/,
  );
  return solto && !/^20\d\d$/.test(solto[1]) ? Number(solto[1]) * 100 : null;
}
