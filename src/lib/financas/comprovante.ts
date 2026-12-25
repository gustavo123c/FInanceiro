// Texto de comprovante compartilhado por app de banco ("Pix enviado R$ 50,00 Para: Fulano...").
import { dataReal } from "./datas";
import { parseValorBR } from "./dinheiro";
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
    for (const m of l.matchAll(/\b(\d{1,2})(?:\/|\s+(?:de\s+)?)(\d{1,2}|[a-z]{3,9})(?:(?:\/|\s+(?:de\s+)?)(\d{4}|\d{2})\b)?/g)) {
      const mes = /^\d/.test(m[2]) ? (m[0].includes("/") ? Number(m[2]) : 0) : NOMES_MES.findIndex((n) => m[2] === n || m[2] === n.slice(0, 3)) + 1;
      if (!mes) continue;
      const ano = m[3]?.length === 2 ? `20${m[3]}` : (m[3] ?? hoje.slice(0, 4));
      let iso = `${ano}-${dd(mes)}-${dd(m[1])}`;
      if (!m[3] && iso > hoje) iso = `${Number(ano) - 1}${iso.slice(4)}`;
      if (iso <= hoje && dataReal(iso)) return iso;
    }
  }
  return null;
}

const NOME_PROPRIO = "([A-ZÀ-Ú][\\wÀ-ú.]*(?:\\s+(?:d[aeo]s?\\s+|e\\s+)?[A-ZÀ-Ú][\\wÀ-ú.]*)*)";

export function lerComprovante(textoOriginal: string, hoje: string): ComprovanteLido | null {
  const texto = textoOriginal.replace(/\r/g, "").trim();
  if (!texto) return null;
  const linhas = texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const plano = sem(texto);

  // Valor: o "valor pago" (já com multa ou desconto) ou o primeiro "R$ ...", que costuma estar no topo.
  const VALOR = "R\\$\\s?-?\\s?(\\d{1,3}(?:\\.\\d{3})*(?:,\\d{2})|\\d+(?:,\\d{2})?)";
  const mValor = texto.match(new RegExp(`(?:valor (?:total )?pago|total pago|valor total)\\s*:?\\s*${VALOR}`, "i")) ?? texto.match(new RegExp(VALOR));
  const valorCentavos = mValor ? parseValorBR(mValor[1]) : null;
  const data = acharData(linhas, hoje);

  const recebido = /(pix|transferencia|ted|doc)?\s*recebid[oa]|voce recebeu|recebeu um pix|credito em conta|deposito recebido/.test(plano);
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
  // Aviso de compra no cartão: "R$ 45,90 em PADARIA DO ZE em 12/12"
  const mLoja = /\bcompra\b/.test(plano)
    ? texto.match(new RegExp(`${VALOR}\\s*,?\\s+(?:em|no|na)\\s+(.+?)(?=\\s+(?:em|no dia|dia|às|as)\\s|[,.]|$)`, "m"))
    : null;
  const loja = mLoja && !/^\d/.test(mLoja[2]) ? titulo(mLoja[2]) : null;

  if (valorCentavos === null && !pessoa) {
    // Não parece comprovante: tenta como frase ("uber 23,50 ontem")
    const r = interpretarTexto(texto.split("\n")[0], hoje);
    if (!r || r.tipo === "transferencia" || r.tipo === "investimento") return null;
    return { tipo: r.tipo, valorCentavos: r.valorCentavos, data: r.data, descricao: r.descricao, pessoa: r.pessoa };
  }
  const pix = /\bpix\b/.test(plano);
  const descricao = pessoa ?? loja ?? (pix ? (recebido ? "Pix recebido" : "Pix enviado") : recebido ? "Transferência recebida" : "Pagamento");
  const formaPagamento: FormaPagamento | null = pix
    ? "pix"
    : /\bboleto\b/.test(plano)
      ? "boleto"
      : /\bdebito\b/.test(plano)
        ? "debito"
        : /\bcredito\b(?! em conta)|cartao final/.test(plano)
          ? "credito"
          : null;
  return { tipo, valorCentavos, data: data ?? hoje, descricao, pessoa, ...(formaPagamento && { formaPagamento }) };
}
