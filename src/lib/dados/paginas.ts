import { registrarErro } from "../seguranca";

/** O máximo de linhas que o PostgREST devolve por vez. */
const PAGINA = 1000;
const JUNTAS = 4;

/** Lê tudo, em páginas. Quase sempre basta a primeira; se ela vier cheia, as próximas vão de quatro em quatro ao mesmo tempo. */
export async function lerPaginado<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const todas: T[] = [];
  for (let n = 0, juntas = 1; ; n += juntas, juntas = JUNTAS) {
    const lote = await Promise.all(Array.from({ length: n ? JUNTAS : 1 }, (_, i) => pagina((n + i) * PAGINA, (n + i + 1) * PAGINA - 1)));
    // Na ordem: depois da página incompleta não há mais nada, e o que veio dela em diante não importa.
    for (const { data, error } of lote) {
      if (error || !data) {
        registrarErro("leitura em páginas", error);
        throw new Error("Não foi possível carregar os dados.");
      }
      todas.push(...data);
      if (data.length < PAGINA) return todas;
    }
  }
}
