// Endereço e chave PÚBLICA (publishable) do projeto Supabase do Saldo.
// A chave publishable é feita para ser pública (o RLS protege os dados), então fica no código:
// assim o site funciona em qualquer hospedagem (Vercel, Render, Docker) mesmo se a variável
// de ambiente estiver faltando ou errada. Para apontar para OUTRO projeto, defina
// NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY com o endereço desse projeto.

const URL_PADRAO = "https://brcvxhzgipntfvoypxhb.supabase.co";
const CHAVE_PADRAO = "sb_publishable_bf3ubLazsRi9Oz3aLbdRPg_Zw6JV4dt";

const urlEnv = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
const outroProjeto = !!urlEnv && urlEnv !== URL_PADRAO;

export const SUPABASE_URL = outroProjeto ? urlEnv : URL_PADRAO;
export const SUPABASE_CHAVE = outroProjeto ? (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "") : CHAVE_PADRAO;

/**
 * Só para rodar em container: o servidor fala com o Supabase por SUPABASE_URL_INTERNO, e o navegador continua
 * recebendo o endereço público (links de anexos, envio de arquivos). Sem a variável, nada muda.
 */
export function redeInterna(publico: string, interno: string | undefined) {
  const destino = interno?.trim().replace(/\/+$/, "");
  if (!destino) return {};
  const trocar = (url: string) => (url.startsWith(`${publico}/`) ? destino + url.slice(publico.length) : url);
  const fetchInterno: typeof fetch = (entrada, init) =>
    entrada instanceof Request ? fetch(new Request(trocar(entrada.url), entrada), init) : fetch(trocar(String(entrada)), init);
  return { global: { fetch: fetchInterno } };
}

/** Opções de rede de todo cliente do Supabase criado no servidor. */
export const REDE = redeInterna(SUPABASE_URL, process.env.SUPABASE_URL_INTERNO);
