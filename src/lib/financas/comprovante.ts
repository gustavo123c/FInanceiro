// Texto de comprovante compartilhado por app de banco ("Pix enviado R$ 50,00 Para: Fulano...").
import { parseValorBR } from "./dinheiro";
import { interpretarTexto } from "./texto-livre";

export interface ComprovanteLido {
  tipo: "entrada" | "saida";
  valorCentavos: number | null;
  data: string | null;
  descricao: string;
  pessoa: string | null;
}

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function titulo(nome: string) {
  return nome
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, (m) => m.toLowerCase());
}

export function lerComprovante(textoOriginal: string, hoje: string): ComprovanteLido | null {
  const texto = textoOriginal.replace(/\r/g, "").trim();
  if (!texto) return null;
  const linhas = texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const plano = sem(texto);

  // Valor: o primeiro "R$ ..." (comprovantes põem o valor no topo)
  const mValor = texto.match(/R\$\s?-?\s?(\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2})?)/);
  const valorCentavos = mValor ? parseValorBR(mValor[1]) : null;

  // Data dd/mm/aaaa (ou dd/mm/aa)
  let data: string | null = null;
  const mData = texto.match(/\b(\d{2})\/(\d{2})\/(\d{4}|\d{2})\b/);
  if (mData) {
    const ano = mData[3].length === 2 ? `20${mData[3]}` : mData[3];
    const cand = `${ano}-${mData[2]}-${mData[1]}`;
    if (cand <= hoje && !Number.isNaN(Date.parse(cand))) data = cand;
  }

  const recebido = /(pix|transferencia|ted|doc)?\s*recebid[oa]|voce recebeu|recebeu um pix|credito em conta|deposito recebido/.test(plano);
  const tipo: ComprovanteLido["tipo"] = recebido ? "entrada" : "saida";

  // Quem: depois de "Para"/"Destinatário"/"Favorecido" (enviado) ou "De"/"Pagador"/"Origem" (recebido)
  const rotulos = recebido
    ? ["de", "pagador", "origem", "remetente", "quem pagou", "enviado por"]
    : ["para", "destinatario", "favorecido", "recebedor", "quem recebeu", "nome do recebedor", "beneficiario"];
  let pessoa: string | null = null;
  for (let i = 0; i < linhas.length && !pessoa; i++) {
    const l = sem(linhas[i]);
    for (const r of rotulos) {
      const m = l.match(new RegExp(`^${r}\\s*[:\\-]?\\s*(.*)$`));
      if (!m) continue;
      const resto = linhas[i].slice(linhas[i].length - m[1].length).trim();
      const nome = resto || linhas[i + 1] || "";
      if (nome && !/\d{3}/.test(nome) && !/^r\$/i.test(nome)) pessoa = titulo(nome.replace(/^nome\s*:?\s*/i, ""));
      break;
    }
  }

  if (valorCentavos === null && !pessoa) {
    // Não parece comprovante: tenta como frase ("uber 23,50 ontem")
    const r = interpretarTexto(texto.split("\n")[0], hoje);
    if (!r || r.tipo === "transferencia" || r.tipo === "investimento") return null;
    return { tipo: r.tipo, valorCentavos: r.valorCentavos, data: r.data, descricao: r.descricao, pessoa: r.pessoa };
  }
  const pix = /\bpix\b/.test(plano);
  const descricao = pessoa ?? (pix ? (recebido ? "Pix recebido" : "Pix enviado") : recebido ? "Transferência recebida" : "Pagamento");
  return { tipo, valorCentavos, data: data ?? hoje, descricao, pessoa };
}
