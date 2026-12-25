// Lançamentos feitos sem internet: ficam guardados no aparelho (por usuário) e são enviados quando a conexão volta.
import type { criarLancamento } from "@/app/acoes-lancamentos";

export type DadosFila = Parameters<typeof criarLancamento>[0];

export interface ItemFila {
  id: string;
  criadoEm: number;
  dados: DadosFila;
  resumo: string; // "Mercado R$ 42,50"
  /** A requisição pode ter chegado ao servidor antes de cair: no reenvio, checa duplicata. */
  talvezEnviado: boolean;
  /** Empresa aberta quando foi lançado: só é enviado com ela aberta. */
  empresaNome?: string;
  /** Por que o último envio foi recusado. O item continua guardado até ser enviado ou descartado pela pessoa. */
  erro?: string;
}

const EVENTO = "saldo-fila";
const chave = (usuario: string) => `saldo-fila:${usuario}`;

export function lerFila(usuario: string): ItemFila[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(chave(usuario)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function gravar(usuario: string, itens: ItemFila[]) {
  if (itens.length) localStorage.setItem(chave(usuario), JSON.stringify(itens));
  else localStorage.removeItem(chave(usuario));
  window.dispatchEvent(new Event(EVENTO));
}

export function adicionarNaFila(usuario: string, dados: DadosFila, resumo: string, talvezEnviado: boolean, empresaNome?: string) {
  const item: ItemFila = { id: crypto.randomUUID(), criadoEm: Date.now(), dados, resumo, talvezEnviado, empresaNome };
  gravar(usuario, [...lerFila(usuario), item]);
}

export function marcarErroNaFila(usuario: string, id: string, erro: string) {
  gravar(
    usuario,
    lerFila(usuario).map((i) => (i.id === id ? { ...i, erro } : i)),
  );
}

/** O que mandar ao servidor: com o código de envio, repetir não duplica. Itens antigos, sem código, usam o próprio id. */
export function envioDaFila(item: ItemFila): DadosFila {
  return {
    ...item.dados,
    envioId: item.dados.envioId ?? item.id,
    // Só um item antigo que talvez tenha chegado ainda depende da comparação por data, valor e descrição.
    confirmarDuplicata: !!item.dados.envioId || !item.talvezEnviado,
  };
}

export function tirarDaFila(usuario: string, id: string) {
  gravar(
    usuario,
    lerFila(usuario).filter((i) => i.id !== id),
  );
}

/** Para useSyncExternalStore: avisa quando a fila muda (nesta aba ou em outra). */
export function assinarFila(aviso: () => void) {
  window.addEventListener(EVENTO, aviso);
  window.addEventListener("storage", aviso);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener("storage", aviso);
  };
}

export const semInternet = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Falha de rede (sem resposta do servidor), e não um defeito do código ou um erro de validação. */
export function ehErroDeRede(e: unknown): boolean {
  // As frases dos navegadores: Chrome "Failed to fetch", Firefox "NetworkError…", Safari "Load failed".
  return /failed to fetch|fetch failed|networkerror|network error|load failed|connection (was|lost|refused|reset|closed)/i.test(
    e instanceof Error ? e.message : String(e),
  );
}

/** Apaga as páginas guardadas para uso offline (ao sair da conta: são dados financeiros). */
export async function limparPaginasOffline() {
  if (typeof caches === "undefined") return;
  for (const k of await caches.keys()) if (k.includes("-paginas")) await caches.delete(k);
}

/** Outra pessoa (ou outra empresa) abriu o site neste aparelho sem a anterior sair: as telas guardadas não são dela. */
export async function limparSeMudouDePessoa(dono: string) {
  const antes = localStorage.getItem("saldo-dono");
  if (antes === dono) return;
  localStorage.setItem("saldo-dono", dono);
  if (antes) await limparPaginasOffline();
}
