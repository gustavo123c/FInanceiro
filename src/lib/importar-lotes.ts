// Planilhas grandes vão em partes: cada pedido fica pequeno, a tela mostra o andamento e uma queda não perde o que já foi salvo.

/** Linhas por pedido. */
export const TAMANHO_LOTE = 500;
/** Acima disso, o navegador do celular sofre para mostrar e conferir. */
export const MAX_LINHAS = 20_000;

export interface Lote<T> {
  /** Código do lote: se o mesmo pedido chegar duas vezes, o banco grava só a primeira. */
  id: string;
  itens: T[];
}

export function emLotes<T>(itens: T[], tamanho = TAMANHO_LOTE): Lote<T>[] {
  const lotes: Lote<T>[] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push({ id: crypto.randomUUID(), itens: itens.slice(i, i + tamanho) });
  return lotes;
}

type Resposta = { ok: true } | { ok: false; erro: string };
/** `proximo` é o primeiro lote sem confirmação: continuar daí é seguro, mesmo que ele tenha sido salvo e a resposta tenha se perdido. */
export type Andamento = { ok: true } | { ok: false; erro: string; proximo: number };

export async function enviarLotes<T>(
  lotes: Lote<T>[],
  {
    inicio = 0,
    enviar,
    aoAvancar,
    esperar = (ms) => new Promise((r) => setTimeout(r, ms)),
  }: {
    inicio?: number;
    enviar: (lote: Lote<T>, posicao: { primeiro: boolean; ultimo: boolean }) => Promise<Resposta>;
    aoAvancar?: (prontos: number) => void;
    esperar?: (ms: number) => Promise<unknown>;
  },
): Promise<Andamento> {
  for (let k = inicio; k < lotes.length; k++) {
    let r: Resposta | null = null;
    // Rede oscilando: três tentativas. Recusa do servidor (limite do plano, dado inválido) não adianta repetir.
    for (let tentativa = 0; tentativa < 3 && !r; tentativa++) {
      if (tentativa) await esperar(1000 * tentativa);
      try {
        r = await enviar(lotes[k], { primeiro: k === 0, ultimo: k === lotes.length - 1 });
      } catch (e) {
        console.error(e);
      }
    }
    if (!r) return { ok: false, erro: "A conexão caiu no meio da importação.", proximo: k };
    if (!r.ok) return { ok: false, erro: r.erro, proximo: k };
    aoAvancar?.(k + 1);
  }
  return { ok: true };
}

/**
 * Divide uma lista de textos para um filtro "in": ela vai no endereço do pedido, e o servidor recusa endereços
 * com mais de 8 mil caracteres. Conta o tamanho já codificado, porque acento e barra ocupam mais.
 */
export function porTamanho(valores: string[], maximo = 6000): string[][] {
  const grupos: string[][] = [];
  let usado = Infinity;
  for (const v of valores) {
    const tamanho = encodeURIComponent(v).length + 9; // vírgula e aspas, também codificadas
    if (usado + tamanho > maximo) {
      grupos.push([]);
      usado = 0;
    }
    grupos[grupos.length - 1].push(v);
    usado += tamanho;
  }
  return grupos;
}
