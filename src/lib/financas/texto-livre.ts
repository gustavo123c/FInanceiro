// Entende lançamentos digitados em português: "uber 24,50", "recebi 65 do caio ontem",
// "investi 100,50", "gasolina 80 sábado". Roda no navegador, sem IA e sem rede.
import type { FormaPagamento, TipoMovimento } from "./tipos";
import { parseValorBR } from "./dinheiro";
import { somarDias, ultimoDiaDaSemana } from "./datas";
import { CATEGORIA_CARTAO, CATEGORIA_PESSOAS, ehPagamentoDeFatura, sugerirCategoria, type RegraCategorizacao } from "./categorias";
import { capitalizar, normalizar } from "./texto";

export interface LancamentoInterpretado {
  tipo: TipoMovimento;
  valorCentavos: number | null;
  data: string;
  descricao: string;
  categoria: string | null;
  pessoa: string | null;
  formaPagamento: FormaPagamento | null;
  ehPagamentoFatura: boolean;
}

const DIAS_SEMANA: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  "segunda-feira": 1,
  terca: 2,
  "terca-feira": 2,
  quarta: 3,
  "quarta-feira": 3,
  quinta: 4,
  "quinta-feira": 4,
  sexta: 5,
  "sexta-feira": 5,
  sabado: 6,
};

const VERBOS_ENTRADA = ["recebi", "ganhei", "entrou", "caiu", "recebido", "recebimento"];
const VERBOS_INVEST = ["investi", "apliquei", "aportei", "investimento", "aplicacao", "aporte", "guardei"];
const VERBOS_SAIDA = ["paguei", "gastei", "comprei", "mandei", "enviei", "transferi", "passei", "dei"];
const PALAVRAS_SALARIO = ["salario", "pagamento do trabalho", "trabalho"];
const FORMAS: Record<string, FormaPagamento> = {
  pix: "pix",
  debito: "debito",
  credito: "credito",
  "no credito": "credito",
  cartao: "credito",
  dinheiro: "dinheiro",
  especie: "dinheiro",
  boleto: "boleto",
};
const LIGACOES = new Set([
  "de",
  "do",
  "da",
  "dos",
  "das",
  "para",
  "pra",
  "pro",
  "pros",
  "pras",
  "no",
  "na",
  "em",
  "com",
  "o",
  "a",
  "reais",
  "r",
  "rs",
  "real",
  "e",
  "um",
  "uma",
  "por",
]);

/** Remove acentos mas mantém maiúsculas/minúsculas e posições (mesmo comprimento não garantido). */
function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Como se fala e como o celular transcreve: "12 reais e 90 centavos" → "12,90 reais", "24 e 50" → "24,50", "90 centavos" → "0,90". */
export function juntarCentavos(texto: string): string {
  return texto
    .replace(
      /(?<![\d/.,])(\d[\d.]*)\s*(?:reais|real|contos?|pilas?)\s+e\s+(\d{1,2})\s+centavos?\b/gi,
      (_, r: string, c: string) => `${r},${c.padStart(2, "0")} reais`,
    )
    .replace(/(?<![\d/.,])(\d[\d.]*)\s*(?:reais|real|contos?|pilas?)\s+e\s+(\d{2})(?![\d/.,]|\s*(?:reais|x\b|vezes))/gi, "$1,$2 reais")
    .replace(/(?<![\d/.,]|\bdia\s)(\d{1,4})\s+e\s+(\d{2})(?![\d/.,]|\s*(?:reais|x\b|vezes))(?:\s+centavos?\b)?/gi, "$1,$2")
    .replace(/(?<![\d/.,])(\d{1,2})\s+centavos?\b/gi, (_, c: string) => `0,${c.padStart(2, "0")}`);
}

export function interpretarTexto(textoOriginal: string, hoje: string, regras: RegraCategorizacao[] = []): LancamentoInterpretado | null {
  const original = juntarCentavos(textoOriginal.trim());
  if (!original) return null;

  // Tokens preservando a grafia original (para nomes) e uma versão normalizada (para regras).
  let tokens = original.split(/\s+/).map((t) => ({ orig: t.replace(/[!?;]+$/g, ""), n: semAcento(t.toLowerCase()).replace(/[!?;]+$/g, "") }));

  // 1) Data
  let data = hoje;
  const restantes: typeof tokens = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].n;
    const dm = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
    if (dm) {
      const ano = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : Number(hoje.slice(0, 4));
      const cand = `${ano}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
      data = !dm[3] && cand > hoje ? `${ano - 1}${cand.slice(4)}` : cand;
      continue;
    }
    if (t === "hoje") {
      data = hoje;
      continue;
    }
    if (t === "ontem") {
      data = somarDias(hoje, -1);
      continue;
    }
    if (t === "anteontem") {
      data = somarDias(hoje, -2);
      continue;
    }
    if (t in DIAS_SEMANA) {
      data = ultimoDiaDaSemana(hoje, DIAS_SEMANA[t]);
      // "sábado passado" / "na sexta" → mesma regra
      if (tokens[i + 1]?.n === "passado" || tokens[i + 1]?.n === "passada") i++;
      if (restantes.length && ["no", "na"].includes(restantes[restantes.length - 1].n)) restantes.pop();
      continue;
    }
    if (t === "dia" && /^\d{1,2}$/.test(tokens[i + 1]?.n ?? "")) {
      const d = tokens[i + 1].n.padStart(2, "0");
      const cand = hoje.slice(0, 8) + d;
      data = cand > hoje ? somarDias(cand.slice(0, 8) + "01", -1).slice(0, 8) + d : cand;
      i++;
      continue;
    }
    restantes.push(tokens[i]);
  }
  tokens = restantes;

  // 2) Valor: o último token que parece número (com ou sem "R$").
  let valorCentavos: number | null = null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const bruto = tokens[i].n.replace(/^r\$/, "");
    if (!bruto) continue;
    const v = parseValorBR(bruto);
    if (v !== null) {
      valorCentavos = v;
      tokens.splice(i, 1);
      if (tokens[i - 1]?.n === "r$") tokens.splice(i - 1, 1);
      break;
    }
  }
  tokens = tokens.filter((t) => t.n !== "r$");

  // 3) Tipo
  const palavras = tokens.map((t) => t.n);
  const textoN = normalizar(palavras.join(" "));
  let tipo: TipoMovimento = "saida";
  if (palavras.some((p) => VERBOS_INVEST.includes(p))) tipo = "investimento";
  else if (palavras.some((p) => VERBOS_ENTRADA.includes(p)) || PALAVRAS_SALARIO.some((p) => textoN === p || textoN.startsWith(p + " "))) tipo = "entrada";

  // 4) Forma de pagamento
  let formaPagamento: FormaPagamento | null = null;
  tokens = tokens
    .filter((t, i) => {
      const f = FORMAS[t.n];
      if (!f) return true;
      // "cartao" só é forma de pagamento se não for "fatura do cartão"
      if (t.n === "cartao" && palavras.includes("fatura")) return true;
      formaPagamento = f;
      if (i > 0 && ["no", "na", "via", "em", "de"].includes(tokens[i - 1].n)) tokens[i - 1].n = "__remover__";
      return false;
    })
    .filter((t) => t.n !== "__remover__");

  // 5) Pessoa: "do Caio" (entrada) / "para a Nina", "pra Nina" (saída)
  let pessoa: string | null = null;
  const marcadores = tipo === "entrada" ? ["do", "da", "de"] : ["para", "pra", "pro"];
  for (let i = 0; i < tokens.length; i++) {
    if (!marcadores.includes(tokens[i].n)) continue;
    let j = i + 1;
    if (["a", "o"].includes(tokens[j]?.n ?? "")) j++;
    const nome: string[] = [];
    while (j < tokens.length && !LIGACOES.has(tokens[j].n) && !VERBOS_SAIDA.includes(tokens[j].n) && !VERBOS_ENTRADA.includes(tokens[j].n)) {
      nome.push(tokens[j].orig);
      j++;
    }
    if (nome.length && !PALAVRAS_SALARIO.includes(normalizar(nome.join(" ")))) {
      pessoa = capitalizar(nome.join(" ").toLowerCase());
      tokens.splice(i, j - i);
      break;
    }
  }

  // 6) Descrição = o que sobrou, sem verbos e conectivos
  const todasVerbos = new Set([...VERBOS_ENTRADA, ...VERBOS_INVEST, ...VERBOS_SAIDA]);
  const resto = tokens.filter((t) => !todasVerbos.has(t.n) && !LIGACOES.has(t.n)).map((t) => t.orig);
  let descricao = resto.join(" ").trim();
  if (descricao) descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1);
  if (!descricao) {
    if (pessoa) descricao = pessoa;
    else if (tipo === "investimento") descricao = "Investimento";
    else if (tipo === "entrada") descricao = "Entrada";
    else descricao = "Gasto";
  }

  // 7) Categoria
  const ehFatura = tipo === "saida" && ehPagamentoDeFatura(descricao);
  let categoria: string | null = null;
  if (tipo === "saida") {
    if (ehFatura) categoria = CATEGORIA_CARTAO;
    else if (pessoa && normalizar(descricao) === normalizar(pessoa)) categoria = CATEGORIA_PESSOAS;
    else categoria = sugerirCategoria(descricao, regras) ?? (pessoa ? CATEGORIA_PESSOAS : null);
  }
  if (tipo === "entrada" && PALAVRAS_SALARIO.includes(normalizar(descricao))) descricao = "Salário";

  return { tipo, valorCentavos, data, descricao, categoria, pessoa, formaPagamento, ehPagamentoFatura: ehFatura };
}
