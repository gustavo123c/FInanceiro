import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { cache } from "react";
import { cookieSeguro } from "@/lib/seguranca";

export async function criarClienteServidor() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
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
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return sub ? { supabase, id: sub as string, email: (data!.claims.email as string | undefined) ?? null } : null;
});
