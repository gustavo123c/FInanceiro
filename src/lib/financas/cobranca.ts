// "Na espera": quem te deve (ou a quem você deve) e a mensagem pronta de cobrança.
import { formatarBRL } from "./dinheiro";

export interface ItemEspera {
  id: string;
  tipo: string;
  descricao: string;
  pessoa?: string | null;
  valorCentavos: number;
}

export interface Devedor {
  nome: string;
  total: number;
  itens: ItemEspera[];
}

/** Agrupa por pessoa (ou pela descrição, quando não há pessoa), do maior valor para o menor. */
export function agruparPorPessoa(itens: ItemEspera[]): Devedor[] {
  const grupos = new Map<string, Devedor>();
  for (const t of itens) {
    const nome = (t.pessoa ?? t.descricao).trim() || "Sem nome";
    const chave = nome.toLocaleLowerCase("pt-BR");
    const g = grupos.get(chave) ?? { nome, total: 0, itens: [] };
    g.total += t.valorCentavos;
    g.itens.push(t);
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Texto educado de lembrete. Usa só o primeiro nome. */
export function mensagemCobranca(d: Devedor): string {
  const primeiro = d.nome.split(/\s+/)[0];
  const valor = formatarBRL(d.total).replace(/ /g, " ");
  const detalhes = d.itens.filter((t) => t.descricao.trim() && t.descricao.trim().toLocaleLowerCase("pt-BR") !== d.nome.toLocaleLowerCase("pt-BR"));
  let corpo: string;
  if (d.itens.length > 1 && detalhes.length > 0) {
    const linhas = d.itens.map((t) => `• ${t.descricao.trim() || "—"}: ${formatarBRL(t.valorCentavos).replace(/ /g, " ")}`);
    corpo = `Passando para lembrar dos ${valor} que ficaram em aberto:\n${linhas.join("\n")}`;
  } else if (detalhes.length === 1) {
    corpo = `Passando para lembrar dos ${valor} (${detalhes[0].descricao.trim()}).`;
  } else {
    corpo = `Passando para lembrar dos ${valor} que ficaram em aberto.`;
  }
  return `Oi, ${primeiro}! Tudo bem? ${corpo}\nQuando puder, me avisa. Obrigado!`;
}

/** Abre o WhatsApp com a mensagem pronta; a pessoa escolhe o contato. */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

/** Lembrete com o Pix "copia e cola" no fim, pronto para a pessoa colar no banco. */
export function mensagemComPix(d: Devedor, pixCopiaECola: string): string {
  return `${mensagemCobranca(d)}\n\nSe preferir, é só pagar com este Pix copia e cola:\n${pixCopiaECola}`;
}
