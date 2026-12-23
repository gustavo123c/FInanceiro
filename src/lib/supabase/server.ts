import "server-only";
import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { cache } from "react";
import { cookieSeguro } from "@/lib/seguranca";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";

export async function criarClienteServidor() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(lista) {
        try {
          lista.forEach(({ name, value, options }) => cookieStore.set(name, value, cookieSeguro(options)));
        } catch {
          // Chamado de um Server Component: o proxy renova a sessão, pode ignorar.
        }
      },
    },
  });
}

/** Id do usuário logado (verificado pelo JWT) ou null. */
export const usuarioAtual = cache(async function usuarioAtual() {
  await io(); // a partir daqui roda a cada requisição (relógio, sessão)
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.getClaims();
  // Login fora do ar não é "saiu da conta": quem chama mostra erro, em vez de mandar para /entrar.
  if (isAuthRetryableFetchError(error)) throw new Error("Não foi possível conferir a sessão agora.");
  const sub = data?.claims?.sub;
  return sub ? { supabase, id: sub as string, email: (data!.claims.email as string | undefined) ?? null } : null;
});
