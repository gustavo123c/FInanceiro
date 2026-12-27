// Entende lançamentos digitados em português: "uber 24,50", "recebi 65 do caio ontem",
// "investi 100,50", "gasolina 80 sábado". Roda no navegador, sem IA e sem rede.
import type { FormaPagamento, TipoMovimento } from "./tipos";
import { parseValorBR } from "./dinheiro";
import { lerVencimento } from "./a-vencer";
import { somarDias, ultimoDiaDaSemana } from "./datas";
import { CATEGORIA_CARTAO, CATEGORIA_PESSOAS, ehPagamentoDeFatura, sugerirCategoria, type RegraCategorizacao } from "./categorias";
import { diasNoMes } from "./periodo";
import { TAMBEM_NOMES } from "./nome-no-banco";
import { capitalizar, normalizar } from "./texto";

export interface LancamentoInterpretado {
  tipo: TipoMovimento;
  valorCentavos: number | null;
  data: string;
  /** Conta que ainda não foi paga ("vence dia 28"): o mesmo dia de `data`. */
  vencimento: string | null;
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
// Dizem que o dinheiro entrou, mas fazem parte do nome do lançamento: "reembolso 45,90", "estorno netflix".
const SINAIS_ENTRADA = ["reembolso", "estorno", "cashback", "rendimento", "rendimentos", "aposentadoria", "vendi", "venda", "devolveram", "reembolsaram"];
/** Também são dinheiro que entrou, a não ser que a pessoa diga que pagou: "freela 1200", mas "paguei o freela 300". */
const GANHOS = ["freela", "freelance", "frila", "comissao", "bonus"];
const ME_PAGARAM = ["pagaram", "mandaram"];
/** "Ana me pagou 50", "minha mãe me deu 100": quem mandou o dinheiro. */
const ME_PAGOU =
  /^(?:[oa]\s+)?(\p{L}+(?:\s+\p{L}+){0,2}?)\s+me\s+(?:pagou|devolveu|mandou|passou|transferiu|enviou|deu|reembolsou|fez(?:\s+um)?(?=\s+pix))\s+/iu;
/** "Ana vai me pagar 50 dia 5": ainda não entrou. */
const VAI_ME_PAGAR = /^(?:[oa]\s+)?(\p{L}+(?:\s+\p{L}+){0,2}?)\s+(?:vai|ficou\s+de)\s+me\s+(?:pagar|devolver|mandar|passar|transferir|dar)\s+/iu;
/** Lugares onde se guarda dinheiro: mandar para lá é investir, tirar de lá não é gastar. */
const GUARDADO = /^(?:poupanca|reserva|cofrinho|caixinha)$/;
/** "ganhei 50 de natal": é o motivo, e não quem deu. */
const OCASIAO = /^(?:natal|aniversario|pascoa|formatura|casamento)$/;
/** Verbos que viram o nome do lançamento quando não sobra outro. */
const VIRAM_NOME: Record<string, string> = {
  emprestei: "Empréstimo",
  emprestado: "Empréstimo",
  emprestada: "Empréstimo",
  devolvi: "Devolução",
  devolveram: "Devolução",
  vendi: "Venda",
  saquei: "Saque",
  depositei: "Depósito",
};
const MESES_NOME = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const VERBOS_INVEST = ["investi", "apliquei", "aportei", "investimento", "aplicacao", "aporte", "guardei"];
const VERBOS_SAIDA = ["paguei", "gastei", "comprei", "mandei", "enviei", "transferi", "passei", "dei", "peguei"];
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
  "conto",
  "contos",
  "pila",
  "pilas",
  "e",
  "um",
  "uma",
  "por",
  "pelo",
  "pela",
  "pelos",
  "pelas",
  "me",
  "meu",
  "minha",
]);

// "X para Y": Y só é uma pessoa quando se manda ou se dá algo a ela. Em "material para obra", é o destino da compra.
const SE_DA_A_ALGUEM =
  /^(?:pagamento|transferencia|deposito|emprestimo|adiantamento|mesada|pensao|ajuda|vale|valor|parte|diaria|presentes?|lembranca|lembrancinha|flores)$/;
const DE_IR_A_UM_LUGAR = /^(?:passage(?:m|ns)|viagem|corrida|uber|99|taxi|onibus|metro|trem|gasolina|combustivel|pedagio|estacionamento)$/;
const FAMILIA =
  /^(?:mae|pai|avo|vo|voo?|filh[oa]s?|irma|irmao|tia|tio|prim[oa]|sobrinh[oa]|sogr[oa]|cunhad[oa]|espos[oa]|marido|mulher|namorad[oa]|noiv[oa]|amig[oa]|afilhad[oa]|madrinha|padrinho)$/;

const COMERCIO = /^(?:loja|lojinha|cantina|banca|barraca|quiosque|empresa|firma|escola|faculdade|igreja|oficina|clinica|consultorio|salao)$/;

/**
 * "pix pra padaria": quem recebe é um comércio, e não alguém. O que diz isso é a primeira palavra ("Bar do Zé") ou o
 * nome todo ("Casas Bahia"): em "Ana Mercado", Ana é gente.
 */
function ehComercio(nome: string[]): boolean {
  const palavras = nome.map(normalizar);
  if (!palavras[0] || FAMILIA.test(palavras[0]) || GUARDADO.test(palavras.join(" "))) return false;
  if (COMERCIO.test(palavras[0])) return true;
  if (TAMBEM_NOMES.has(palavras[0])) return false;
  if (sugerirCategoria(palavras[0])) return true;
  return palavras.length > 1 && !palavras.slice(1).some((p) => sugerirCategoria(p)) && !!sugerirCategoria(palavras.join(" "));
}

/** Ligações que podem fazer parte de um nome; artigo e moeda soltos, não. */
const NO_MEIO = /^(?:e|de|do|da|dos|das|no|na|em|com|por|pel[oa]s?)$/;

/** Remove acentos mas mantém maiúsculas/minúsculas e posições (mesmo comprimento não garantido). */
function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** "1,2 mil" → "1200". Sem isto, o "mil" sobrava no nome e o valor virava R$ 1,20. */
const comMil = (texto: string) =>
  texto.replace(/(?<![\d/.,])(\d{1,3})(?:[.,](\d{1,3}))?\s+mil(?=\s|$)/gi, (_, i: string, d = "") => String(Number(i) * 1000 + Number(d.padEnd(3, "0"))));

/** "uber 12 + 15" é uma compra de 27. "gás 110 + água 20" são duas, e quem separa é `separarCompras`. */
function somarParcelas(texto: string): string {
  return texto.replace(
    /(?<![\d/.,])\d[\d.]*(?:,\d{1,2})?(?:\s*\+\s*\d[\d.]*(?:,\d{1,2})?)+(?=$|\s+(?:reais|hoje|hj|ontem|anteontem|no|na|em|dia)(?:\s|$))/gi,
    (conta) => {
      const partes = conta.split("+").map((p) => parseValorBR(p.trim()));
      if (partes.some((p) => p === null)) return conta;
      const total = partes.reduce<number>((s, p) => s + p!, 0);
      return `${Math.floor(total / 100)},${String(total % 100).padStart(2, "0")}`;
    },
  );
}

/** Como se fala e como o celular transcreve: "12 reais e 90 centavos" → "12,90 reais", "24 e 50" → "24,50", "90 centavos" → "0,90". */
export function juntarCentavos(texto: string): string {
  return somarParcelas(comMil(texto))
    .replace(
      /(?<![\d/.,])(\d[\d.]*)\s*(?:reais|real|contos?|pilas?)\s+e\s+(\d{1,2})\s+centavos?\b/gi,
      (_, r: string, c: string) => `${r},${c.padStart(2, "0")} reais`,
    )
    .replace(/(?<![\d/.,])(\d[\d.]*)\s*(?:reais|real|contos?|pilas?)\s+e\s+(\d{2})(?![\d/.,]|\s*(?:reais|x\b|vezes))/gi, "$1,$2 reais")
    .replace(/(?<![\d/.,]|\bdia\s)(\d{1,4})\s+e\s+(\d{2})(?![\d/.,]|\s*(?:reais|x\b|vezes))(?:\s+centavos?\b)?/gi, "$1,$2")
    .replace(/(?<![\d/.,])(\d{1,2})\s+centavos?\b/gi, (_, c: string) => `0,${c.padStart(2, "0")}`);
}

/** Em dezembro, "5 de janeiro" é o que está chegando, e não o de quase um ano atrás. */
function dataPerto(dia: number, mes: number, hoje: string): string | null {
  const passada = dataPassada(dia, mes, hoje);
  if (!passada) return null;
  const mesSeguinte = `${Number(passada.slice(0, 4)) + 1}${passada.slice(4, 7)}`;
  if (dia > diasNoMes(mesSeguinte)) return passada;
  const seguinte = `${mesSeguinte}${passada.slice(7)}`;
  return seguinte <= somarDias(hoje, 45) && passada < somarDias(hoje, -240) ? seguinte : passada;
}

/** Dia e mês sem ano: o mais recente que já passou. null quando o dia não existe ("31/02"). */
function dataPassada(dia: number, mes: number, hoje: string): string | null {
  if (mes < 1 || mes > 12 || dia < 1) return null;
  for (let ano = Number(hoje.slice(0, 4)), voltas = 0; voltas < 5; ano--, voltas++) {
    const m = `${ano}-${String(mes).padStart(2, "0")}`;
    const d = `${m}-${String(dia).padStart(2, "0")}`;
    if (dia <= diasNoMes(m) && d <= hoje) return d;
  }
  return null;
}

export function interpretarTexto(textoOriginal: string, hoje: string, regras: RegraCategorizacao[] = []): LancamentoInterpretado | null {
  let original = juntarCentavos(textoOriginal.trim());
  if (!original) return null;
  const vai = original.match(VAI_ME_PAGAR);
  if (vai) original = `receber ${original.slice(vai[0].length)} de ${vai[1]}`;
  // Comprado para outro dia ("bolo pra amanhã 50") foi pago hoje.
  original = original.replace(/\s+(?:pra|para)\s+amanh[aã](?=\s|$)/gi, "");
  // "luz 180 ainda não paguei": fica em aberto.
  const semPagar = original.replace(/\s+(?:(?:mas|e)\s+)?(?:(?:ainda\s+)?n[aã]o\s+(?:paguei|foi\s+pag[oa])|falta\s+pagar)(?:\s+ainda)?(?=[.!]*$)/i, "");
  const naoPago = semPagar !== original;
  original = semPagar.replace(/(?<=\d)\s+(?:j[aá]\s+)?pag[oa](?=[.!]*$)/i, "");
  // "todo dia 10", "todo mês": aqui só se lança a vez de agora.
  original = original.replace(/\s+todo\s+(?=dia\s+\d)/gi, " ").replace(/\s+(?:todo\s+m[eê]s|por\s+m[eê]s|todos\s+os\s+meses)(?=\s|$)/gi, "");
  const aVencer = lerVencimento(original, hoje);
  if (aVencer) original = `${aVencer.receber ? "recebi " : ""}${aVencer.texto}`;
  // A guia do MEI: aqui "das" é o nome dela, e não uma ligação.
  original = original.replace(/(?<=^|\s)das\s+(mei|simples)(?=\s|$)/gi, (_, g: string) => `DAS-${g.toUpperCase()}`);
  const quem = original.match(ME_PAGOU);
  const pagador = quem && !LIGACOES.has(semAcento(quem[1].toLowerCase())) ? quem[1].replace(/^(meu|minha)\s+/i, "") : null;
  if (pagador) original = `recebi ${original.slice(quem![0].length)}`;
  // A parte do dia não muda o lançamento: "luz ontem à noite".
  original = original.replace(/(?<=\S)\s+(?:à|a|de|da|pela)\s+(?:noite|manhã|manha|tarde|madrugada)(?=\s|$)/gi, "");

  // Tokens preservando a grafia original (para nomes) e uma versão normalizada (para regras).
  let tokens = original.split(/\s+/).map((t) => ({ orig: t.replace(/[!?;]+$/g, ""), n: semAcento(t.toLowerCase()).replace(/[!?;]+$/g, "") }));

  // 1) Data
  let data = hoje;
  const restantes: typeof tokens = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].n;
    const dm = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
    if (dm) {
      const [dia, mes] = [Number(dm[1]), Number(dm[2])];
      const ano = dm[3] && (dm[3].length === 2 ? `20${dm[3]}` : dm[3]);
      const inteira = ano && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(`${ano}-${dm[2].padStart(2, "0")}`);
      const lida = ano ? (inteira ? `${ano}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}` : null) : dataPerto(dia, mes, hoje);
      if (lida) data = lida;
      continue;
    }
    if (t === "hoje" || t === "hj") {
      data = hoje;
      continue;
    }
    if (t === "amanha") {
      data = somarDias(hoje, 1);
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
      // "sábado passado" é o mesmo de "no sábado"; dito no próprio sábado, é o de uma semana atrás.
      if (tokens[i + 1]?.n === "passado" || tokens[i + 1]?.n === "passada") {
        if (data === hoje) data = somarDias(hoje, -7);
        i++;
      }
      if (restantes.length && ["no", "na"].includes(restantes[restantes.length - 1].n)) restantes.pop();
      continue;
    }
    // "dia 3 de novembro", "3 de novembro"
    const inicio = t === "dia" ? i + 1 : i;
    const dia = /^\d{1,2}$/.test(tokens[inicio]?.n ?? "") ? Number(tokens[inicio].n) : 0;
    // "25 dezembro panetone 30": sem o "de", só se sobrar outro número para ser o valor.
    const direto =
      dia > 0 && MESES_NOME.includes(tokens[inicio + 1]?.n) && tokens.some((x, k) => k !== inicio && parseValorBR(x.n.replace(/^r\$/, "")) !== null);
    const doMesDito = tokens[inicio + 1]?.n === "de" ? 2 : direto ? 1 : 0;
    const mesDito = dia && doMesDito ? MESES_NOME.indexOf(tokens[inicio + doMesDito]?.n) + 1 : 0;
    if (mesDito) {
      data = dataPerto(dia, mesDito, hoje) ?? data;
      i = inicio + doMesDito;
      continue;
    }
    if (t === "dia" && dia) {
      // Dia que ainda não chegou é do mês passado; se ele não teve esse dia (31 em novembro), vale o último.
      const doMes = `${hoje.slice(0, 8)}${tokens[inicio].n.padStart(2, "0")}`;
      const fimDoAnterior = somarDias(`${hoje.slice(0, 8)}01`, -1);
      if (dia <= 31) data = doMes <= hoje ? doMes : `${fimDoAnterior.slice(0, 8)}${String(Math.min(dia, Number(fimDoAnterior.slice(8)))).padStart(2, "0")}`;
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
  // "paguei o cartão 900" é a fatura, e não um gasto no crédito.
  const doCartao = tokens.findIndex((t) => t.n === "cartao");
  if (
    doCartao > 0 &&
    !tokens.some((t) => t.n === "fatura") &&
    /^(paguei|pagamento)( (o|do|meu))*$/.test(
      tokens
        .slice(0, doCartao)
        .map((t) => t.n)
        .join(" "),
    )
  )
    tokens.splice(doCartao, 0, { orig: "Fatura", n: "fatura" });

  // 3) Tipo
  const palavras = tokens.map((t) => t.n);
  const textoN = normalizar(palavras.join(" "));
  let tipo: TipoMovimento = "saida";
  if (palavras.some((p) => VERBOS_INVEST.includes(p)) || (palavras.length === 1 && GUARDADO.test(palavras[0]))) tipo = "investimento";
  else if (
    palavras.some((p) => VERBOS_ENTRADA.includes(p) || SINAIS_ENTRADA.includes(p) || ME_PAGARAM.includes(p)) ||
    /^(bolsa familia|auxilio brasil|decimo terceiro)\b/.test(textoN) ||
    (palavras.some((p) => GANHOS.includes(p)) && !palavras.some((p) => VERBOS_SAIDA.includes(p))) ||
    (palavras.includes("peguei") && palavras.some((p) => p === "emprestado" || p === "emprestada")) ||
    PALAVRAS_SALARIO.some((p) => textoN === p || textoN.startsWith(p + " "))
  )
    tipo = "entrada";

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
  let pessoa: string | null = pagador ? capitalizar(pagador.toLowerCase()) : null;
  // "venda do sofá": o que vem depois é a coisa vendida, e não uma pessoa.
  const marcadores = palavras.some((p) => p === "venda" || p === "vendi")
    ? ["para", "pra", "pro"]
    : tipo === "entrada"
      ? ["do", "da", "de"]
      : ["para", "pra", "pro"];
  let destino = "";
  for (let i = 0; i < tokens.length && !pessoa; i++) {
    if (!marcadores.includes(tokens[i].n)) continue;
    let j = i + 1;
    while (["a", "o", "meu", "minha"].includes(tokens[j]?.n ?? "")) j++;
    const nome: string[] = [];
    while (j < tokens.length && !LIGACOES.has(tokens[j].n) && !VERBOS_SAIDA.includes(tokens[j].n) && !VERBOS_ENTRADA.includes(tokens[j].n)) {
      nome.push(tokens[j].orig);
      j++;
    }
    const inicio = j - nome.length;
    const coisas = tokens.slice(0, i).filter((t) => !LIGACOES.has(t.n) && !VERBOS_SAIDA.includes(t.n) && !(t.n in VIRAM_NOME) && !SE_DA_A_ALGUEM.test(t.n));
    const ehPessoa =
      !coisas.length ||
      GUARDADO.test(normalizar(nome.join(" "))) ||
      (!coisas.some((t) => DE_IR_A_UM_LUGAR.test(t.n)) && (FAMILIA.test(normalizar(nome[0] ?? "")) || /^\p{Lu}/u.test(nome[0] ?? "")));
    if (tipo === "saida" && nome.length && !ehPessoa) {
      destino = tokens
        .slice(i, j)
        .map((t) => t.orig)
        .join(" ");
      tokens.splice(i, j - i, { ...tokens[i], orig: destino, n: normalizar(destino) });
      break;
    }
    // O nome do comércio fica na descrição, e é ele que diz a categoria.
    if (tipo === "saida" && ehComercio(nome)) {
      tokens.splice(i, inicio - i);
      break;
    }
    if (nome.length && !PALAVRAS_SALARIO.includes(normalizar(nome.join(" "))) && !OCASIAO.test(normalizar(nome[0]))) {
      pessoa = capitalizar(nome.join(" ").toLowerCase());
      tokens.splice(i, j - i);
      break;
    }
  }

  // "transferi 200 para poupança" é guardar; "tirei 100 da poupança" é o dinheiro voltando.
  let guardado = "";
  if (tipo === "saida" && pessoa && GUARDADO.test(normalizar(pessoa))) {
    tipo = "investimento";
    guardado = pessoa;
    pessoa = null;
  } else if (tipo === "saida" && palavras.some((p) => p === "tirei" || p === "resgatei")) {
    const onde = palavras.find((p) => GUARDADO.test(p));
    if (onde) {
      tipo = "entrada";
      guardado = `Resgate d${onde === "cofrinho" ? "o" : "a"} ${tokens.find((t) => t.n === onde)!.orig.toLowerCase()}`;
    }
  }

  // 6) Descrição = o que sobrou, sem verbos e conectivos
  const todasVerbos = new Set([...VERBOS_ENTRADA, ...ME_PAGARAM, ...VERBOS_INVEST, ...VERBOS_SAIDA]);
  const nomes = tokens.map((t) => !todasVerbos.has(t.n) && !LIGACOES.has(t.n));
  // A ligação entre duas palavras do nome faz parte dele: "arroz e feijão", "pão de queijo".
  const resto = tokens
    .filter((t, i) => nomes[i] || (NO_MEIO.test(t.n) && nomes[i - 1] && nomes[i + 1]))
    .map((t, i, l) =>
      // "vendi um bolo" → "Venda de bolo"
      t.n === "vendi" && l[i + 1] && !NO_MEIO.test(l[i + 1].n) ? "Venda de" : (VIRAM_NOME[t.n] ?? t.orig),
    );
  let descricao = guardado || resto.join(" ").trim();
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
    // Primeiro a coisa, depois o destino: "uber para casa" é transporte, não moradia.
    else
      categoria =
        (destino && sugerirCategoria(descricao.replace(destino, ""), regras)) || sugerirCategoria(descricao, regras) || (pessoa ? CATEGORIA_PESSOAS : null);
  }
  // Uma garrafinha não é a conta de água.
  if (categoria === "Moradia" && valorCentavos !== null && valorCentavos <= 1000 && normalizar(descricao) === "agua") categoria = "Alimentação";
  if (tipo === "entrada" && PALAVRAS_SALARIO.includes(normalizar(descricao))) descricao = "Salário";

  if (aVencer) data = aVencer.data;
  return {
    tipo,
    valorCentavos,
    data,
    vencimento: aVencer || naoPago || data > hoje ? data : null,
    descricao,
    categoria,
    pessoa,
    formaPagamento,
    ehPagamentoFatura: ehFatura,
  };
}
