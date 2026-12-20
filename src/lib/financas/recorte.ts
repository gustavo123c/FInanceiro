// Recorte: ver as telas só de um titular, empreendimento, centro de custo, conta ou categoria (vem do endereço da página).
import type { TransacaoVista } from "@/lib/tipos-app";

/** Valor do filtro para "sem empreendimento", "sem centro de custo"... */
export const NENHUM = "nenhum";

export interface Recorte {
  titular: string | null;
  empreendimento: string | null;
  centro: string | null;
  conta: string | null;
  categoria: string | null;
}

/** Filtros do Início, do Resumo e dos Lançamentos. */
export const CAMPOS_RECORTE = ["empreendimento", "centro", "conta"] as const;
/** Filtros do painel, dos relatórios e das contas a pagar e receber. */
export const CAMPOS_GERENCIAIS = ["titular", "conta", "categoria", "centro", "empreendimento"] as const;
export type CampoRecorte = (typeof CAMPOS_GERENCIAIS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ler = (v: unknown) => (typeof v === "string" && (v === NENHUM || UUID.test(v)) ? v : null);

export function lerRecorte(sp: Record<string, unknown>, campos: readonly CampoRecorte[] = CAMPOS_RECORTE): Recorte {
  const r: Recorte = { titular: null, empreendimento: null, centro: null, conta: null, categoria: null };
  for (const c of campos) r[c] = ler(sp[c]);
  return r;
}

export const recorteAtivo = (r: Recorte) => CAMPOS_GERENCIAIS.some((c) => r[c]);

const bate = (filtro: string | null, id: string | null | undefined) => !filtro || (filtro === NENHUM ? !id : id === filtro);

export function noRecorte(t: Pick<TransacaoVista, "empreendimentoId" | "centroCustoId" | "contaId">, r: Recorte): boolean {
  return bate(r.empreendimento, t.empreendimentoId) && bate(r.centro, t.centroCustoId) && bate(r.conta, t.contaId);
}

/** "empreendimento=…&centro=…" para manter o recorte ao navegar ("" sem filtro). */
export function paramsDoRecorte(r: Recorte): string {
  const q = new URLSearchParams();
  for (const c of CAMPOS_RECORTE) if (r[c]) q.set(c, r[c]);
  for (const c of CAMPOS_GERENCIAIS) if (r[c]) q.set(c, r[c]);
  return q.toString();
}
