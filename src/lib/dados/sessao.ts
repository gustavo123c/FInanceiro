import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { registrarErro } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import type { Empresa, Papel, Perfil } from "@/lib/tipos-app";

/** Lista vazia é "não tem nada"; erro do banco é outra coisa, e a tela precisa dizer isso (error.tsx, com "Tentar de novo"). */
export function semErro<T extends { error: unknown }>(r: T, onde: string): T {
  if (r.error) {
    registrarErro(onde, r.error);
    throw new Error("Não foi possível carregar os dados.");
  }
  return r;
}

/**
 * Exige login e devolve o cliente + perfil; manda para /entrar se não estiver logado.
 * Sessão + perfil + empresa atual + papel. Memorizado por requisição (cache): o layout e a página
 * pedem os mesmos dados e só uma ida ao banco acontece. Perfil e empresa vêm numa consulta só,
 * em paralelo com o papel.
 */
export const exigirUsuario = cache(async () => {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const [perfilLido, papelLido] = await Promise.all([
    u.supabase
      .from("usuarios")
      .select(
        "id, nome, modo_cartao, apagar_originais, onboarding_ok, cartao_dia_fechamento, cartao_dia_vencimento, empresa_atual_id, empresa:empresas!usuarios_empresa_atual_id_fkey(id, nome, documento, logo_url, moeda, plano_id, assinatura_status)",
      )
      .eq("id", u.id)
      .maybeSingle<Perfil & { empresa: Empresa | null }>(),
    u.supabase.rpc("papel_atual"),
  ]);
  // Sessão recusada pelo banco (PGRST3xx) volta para o login; banco fora do ar, não: a pessoa continua logada.
  if ([perfilLido, papelLido].some((r) => r.error?.code?.startsWith("PGRST3"))) redirect("/entrar");
  const { data: linha } = semErro(perfilLido, "perfil");
  const { data: papel } = semErro(papelLido, "papel");
  if (!linha) redirect("/entrar");
  // O RLS já garante que só volta a empresa de que ele é membro.
  const { empresa, ...perfil } = linha;
  if (!empresa || !papel) redirect("/entrar?erro=empresa");
  return { ...u, perfil: perfil as Perfil, empresa, papel: papel as Papel };
});

/**
 * Perfil e dados da tela na mesma ida ao banco. Quem decide o que a pessoa vê é o RLS, não o perfil:
 * esperar um para pedir o outro só somava o tempo dos dois.
 */
export async function exigirComDados<T>(buscar: (u: NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>) => Promise<T>) {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const dados = buscar(u);
  dados.catch(() => {}); // sessão recusada: o login vem antes do erro dos dados
  const sessao = await exigirUsuario();
  return { ...sessao, dados: await dados };
}

export const modoDoCartao = async () => (await exigirUsuario()).perfil.modo_cartao;

export type Cliente = Awaited<ReturnType<typeof exigirUsuario>>["supabase"];

/** Lê tudo em páginas de 1000 (o máximo que o PostgREST devolve por vez). */
export async function lerPaginado<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error || !data) {
      registrarErro("leitura em páginas", error);
      throw new Error("Não foi possível carregar os dados.");
    }
    todas.push(...data);
    if (data.length < 1000) return todas;
  }
}
