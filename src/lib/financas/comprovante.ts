// Texto de comprovante compartilhado por app de banco ("Pix enviado R$ 50,00 Para: Fulano...").
import { dataReal } from "./datas";
import { parseValorBR } from "./dinheiro";
import { descricaoLimpa, nomeNoBanco } from "./nome-no-banco";
import { MESES } from "./periodo";
import type { FormaPagamento } from "./tipos";
import { interpretarTexto } from "./texto-livre";

export interface ComprovanteLido {
  tipo: "entrada" | "saida";
  valorCentavos: number | null;
  data: string | null;
  descricao: string;
  pessoa: string | null;
  formaPagamento?: FormaPagamento;
  /** O valor é o total, dividido neste número de vezes */
  parcelas?: number;
}

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function titulo(nome: string) {
  return nome
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, (m) => m.toLowerCase());
}

const NOMES_MES = MESES.map(sem);
const dd = (n: string | number) => String(n).padStart(2, "0");

/** A primeira data do texto que já passou. Vencimento e agendamento não contam: vale o dia em que o dinheiro andou. */
function acharData(linhas: string[], hoje: string): string | null {
  for (const linha of linhas) {
    const l = sem(linha);
    if (/vencimento|agendad/.test(l)) continue;
    for (const m of l.matchAll(/\b(\d{1,2})(?:\/|\s+(?:de\s+)?)(\d{1,2}|[a-z]{3,9})(?:\/(\d{4}|\d{2})\b|\s+(?:de\s+)?(\d{4})\b)?/g)) {
      const mes = /^\d/.test(m[2]) ? (m[0].includes("/") ? Number(m[2]) : 0) : NOMES_MES.findIndex((n) => m[2] === n || m[2] === n.slice(0, 3)) + 1;
      if (!mes) continue;
      // Ano de dois dígitos só depois de barra: em "27/12 08:15" o 08 é a hora.
      const escrito = m[3] ?? m[4];
      const ano = escrito?.length === 2 ? `20${escrito}` : (escrito ?? hoje.slice(0, 4));
      let iso = `${ano}-${dd(mes)}-${dd(m[1])}`;
      if (!escrito && iso > hoje) iso = `${Number(ano) - 1}${iso.slice(4)}`;
      if (iso <= hoje && dataReal(iso)) return iso;
    }
  }
  return null;
}

const NOME_PROPRIO = "([A-ZÀ-Ú][\\wÀ-ú.]*(?:\\s+(?:d[aeo]s?\\s+|e\\s+)?[A-ZÀ-Ú][\\wÀ-ú.]*)*)";

const VALOR = "R[$S]\\s?-?\\s?(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{2})|\\d+(?:,\\d{2})?)";
/** O que o banco escreve entre o valor e a loja: "R$ 300,00 em 3x APROVADA em Loja". */
const ANTES_DA_LOJA = "(?:\\s*,?\\s+(?:foi|aprovad[ao]|realizad[ao]|parcelad[ao]|em \\d{1,2} ?x|no (?:cr[eé]dito|d[eé]bito)))*";
const DEPOIS_DA_LOJA =
  "(?=\\s+(?:para o|com o|no|do|pelo) (?:seu )?cart[aã]o|\\s+cart[aã]o|\\s+(?:foi|valor|aprovad[ao])\\b|\\s+(?:em |no dia |dia )?\\d{1,2}\\/\\d|\\s+(?:[aà]s|em \\d{1,2} ?x)\\s|[,.](?:\\s|$)|\\s+[-–]\\s|$)";
const LOJA = [
  `${VALOR}${ANTES_DA_LOJA}\\s*,?\\s+(?:em|na|no)\\s+(?<loja>.+?)${DEPOIS_DA_LOJA}`,
  `final \\d{4}\\s*[-–:]\\s*(?<loja>.+?)\\s+(?:no )?valor`,
  `aprovad[ao].*?${VALOR}\\s+(?<loja>[^\\d\\s].+?)${DEPOIS_DA_LOJA}`,
];

/** Avisos do banco que não são dinheiro que andou. Lançar um deles seria inventar um gasto. */
export function avisoSemLancamento(texto: string): string | null {
  const t = sem(texto);
  if (
    /\b(compra|transacao|pagamento|pix|transferencia)\b[^.\n]{0,20}\b(negad|recusad)[ao]|\bnao (?:foi|foram) (?:aprovad|autorizad|realizad|concluid)[ao]/.test(
      t,
    )
  )
    return "Essa operação não foi aprovada, então não há o que lançar.";
  if (/\bfatura\b[^.\n]*\b(fechou|fechada|vence|disponivel)\b/.test(t) && !/\b(paga|pago|recebemos)\b/.test(t))
    return "Esse é o aviso da fatura, não o pagamento dela. Lance quando pagar.";
  if (/\bsaldo (?:disponivel |atual )?(?:e de|e|:)\s*r[$s]/.test(t) && !/\b(compra|pix|transferencia|pagamento|pagou|recebeu)\b/.test(t))
    return "Esse é o seu saldo, não um gasto.";
  return null;
}

/** O texto colado parece ter vindo de um banco, e não ter sido escrito pela pessoa. */
export const pareceDoBanco = (texto: string): boolean =>
  /r[$s]\s?-?\s?\d/i.test(texto) &&
  /\n|comprovante|voc[eê] (?:enviou|recebeu|transferiu|pagou)|compra (?:aprovada|negada|recusada|cancelada|de r[$s]|no (?:cr|d))|(?:pix|transfer[eê]ncia) (?:enviad|recebid|realizad)|\bfinal \d{4}\b|estorno|sua fatura|seu saldo|seu pagamento|d[eé]bito autom/i.test(
    texto.trim(),
  );

export function lerComprovante(textoOriginal: string, hoje: string): ComprovanteLido | null {
  const texto = textoOriginal.replace(/\r/g, "").trim();
  if (!texto || avisoSemLancamento(texto)) return null;
  const linhas = texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const plano = sem(texto);

  // Valor: o "valor pago" (já com multa ou desconto) ou o primeiro "R$ ...", que costuma estar no topo.
  const mValor = texto.match(new RegExp(`(?:valor (?:total )?pago|total pago|valor total)\\s*:?\\s*${VALOR}`, "i")) ?? texto.match(new RegExp(VALOR, "i"));
  const valorCentavos = mValor ? parseValorBR(mValor[1]) : null;
  const data = acharData(linhas, hoje);

  const estorno = /\bestorn/.test(plano);
  const recebido = estorno || /(pix|transferencia|ted|doc)?\s*recebid[oa]|voce recebeu|recebeu um pix|credito em conta|deposito recebido/.test(plano);
  const tipo: ComprovanteLido["tipo"] = recebido ? "entrada" : "saida";

  // Quem: depois de "Para"/"Destinatário"/"Favorecido" (enviado) ou "De"/"Pagador"/"Origem" (recebido)
  const rotulos = recebido
    ? ["de", "pagador", "origem", "remetente", "quem pagou", "enviado por"]
    : ["para", "destinatario", "destino", "favorecido", "recebedor", "quem recebeu", "nome do recebedor", "beneficiario"];
  let pessoa: string | null = null;
  for (let i = 0; i < linhas.length && !pessoa; i++) {
    const l = sem(linhas[i]);
    for (const r of rotulos) {
      // Com dois-pontos ou sozinho na linha: "Destino" não é "De", e "Para mais informações" não é um nome.
      const m = l.match(new RegExp(`^${r}(?:\\s*[:\\-]\\s*(.*)|\\s*)$`));
      if (!m) continue;
      const seguintes = linhas.slice(i + 1).filter((x) => !/^nome\s*:?$/i.test(x));
      const nome = (m[1] ? linhas[i].slice(linhas[i].length - m[1].length) : (seguintes[0] ?? "")).trim();
      if (nome && !/\d{3}/.test(nome) && !/^r\$/i.test(nome)) pessoa = titulo(nome.replace(/^nome\s*:?\s*/i, ""));
      break;
    }
  }
  // Numa frase só: "Você enviou R$ 20,00 para Caio Souza via Pix"
  if (!pessoa && valorCentavos !== null) {
    const m = texto.match(new RegExp(`${VALOR}[^\\n]*?\\s${recebido ? "de" : "(?:para|pra|pro)"}\\s+${NOME_PROPRIO}`));
    if (m) pessoa = titulo(m[2].replace(/\.$/, ""));
  }
  // "Pix para Ana Lima, no valor de R$ 50,00"
  if (!pessoa && valorCentavos !== null) {
    const m = texto.match(new RegExp(`(?:[Pp]ix|[Tt]ransferência)[^\\n]*?\\s${recebido ? "de" : "para"}\\s+${NOME_PROPRIO},?\\s+no valor`));
    if (m) pessoa = titulo(m[1]);
  }
  // Aviso de compra no cartão: "R$ 45,90 em PADARIA DO ZE em 12/12"
  const compra = /\bcompra\b/.test(plano);
  const achada = compra
    ? LOJA.map((r) => new RegExp(r, "im").exec(texto)?.groups?.loja).find((l) => l && !/^\d/.test(l))
    : (new RegExp(`voc[eê] pagou ${VALOR}\\s+(?:a|ao|à|para|em|no|na)\\s+(?<loja>.+?)${DEPOIS_DA_LOJA}`, "im").exec(texto)?.groups?.loja ??
      new RegExp(`d[eé]bito autom[aá]tico\\s*:?\\s*(?<loja>[^\\d\\n]+?)\\s+${VALOR}`, "i").exec(texto)?.groups?.loja);
  // "IFD*Sushi" e "DL *UberRides" já têm quem os traduza.
  const loja = achada ? (nomeNoBanco(achada) ? descricaoLimpa(achada) : titulo(achada)) : null;
  const vezes = compra ? Number(plano.match(/\b(?:em )?(\d{1,2}) ?x\b/)?.[1] ?? 1) : 1;

  if (valorCentavos === null && !pessoa) {
    // Não parece comprovante: tenta como frase ("uber 23,50 ontem")
    const r = interpretarTexto(texto.split("\n")[0], hoje);
    if (!r || r.tipo === "transferencia" || r.tipo === "investimento") return null;
    return { tipo: r.tipo, valorCentavos: r.valorCentavos, data: r.data, descricao: r.descricao, pessoa: r.pessoa };
  }
  const pix = /\bpix\b/.test(plano);
  const fatura = !recebido && /\bfatura\b/.test(plano);
  const deQuem = pessoa ?? loja;
  const descricao = estorno
    ? `Estorno${deQuem ? ` ${deQuem}` : ""}`
    : (deQuem ?? (fatura ? "Pagamento da fatura" : pix ? (recebido ? "Pix recebido" : "Pix enviado") : recebido ? "Transferência recebida" : "Pagamento"));
  const formaPagamento: FormaPagamento | null = pix
    ? "pix"
    : /\bboleto\b/.test(plano)
      ? "boleto"
      : /\bdebito\b/.test(plano)
        ? "debito"
        : /\bcredito\b(?! em conta)|cartao (?:com )?final/.test(plano)
          ? "credito"
          : null;
  return {
    tipo,
    valorCentavos,
    data: data ?? hoje,
    descricao,
    pessoa: estorno ? null : pessoa,
    ...(vezes > 1 && vezes <= 48 && { parcelas: vezes }),
    ...(formaPagamento && { formaPagamento }),
  };
}
