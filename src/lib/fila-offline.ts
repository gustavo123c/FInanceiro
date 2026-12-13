// Lançamentos feitos sem internet: ficam guardados no aparelho (por usuário) e são enviados quando a conexão volta.
import type { criarLancamento } from "@/app/acoes";

export type DadosFila = Parameters<typeof criarLancamento>[0];

export interface ItemFila {
  id: string;
  criadoEm: number;
  dados: DadosFila;
  resumo: string; // "Mercado R$ 42,50"
  /** A requisição pode ter chegado ao servidor antes de cair: no reenvio, checa duplicata. */
  talvezEnviado: boolean;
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

export function adicionarNaFila(usuario: string, dados: DadosFila, resumo: string, talvezEnviado: boolean) {
  const item: ItemFila = { id: crypto.randomUUID(), criadoEm: Date.now(), dados, resumo, talvezEnviado };
  gravar(usuario, [...lerFila(usuario), item]);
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

/** Falha de rede (sem resposta do servidor), e não um erro de validação. */
export function ehErroDeRede(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return e instanceof TypeError || /fetch|network|rede|Load failed|connection/i.test(msg);
}

/** Apaga as páginas guardadas para uso offline (ao sair da conta: são dados financeiros). */
export async function limparPaginasOffline() {
  if (typeof caches === "undefined") return;
  for (const k of await caches.keys()) if (k.includes("-paginas")) await caches.delete(k);
}
