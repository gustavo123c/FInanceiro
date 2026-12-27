// O que toda ação de equipe faz: confere a sessão e o papel, e troca o erro do banco por uma frase que a pessoa entende.
import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErroVisivel, mensagemSegura } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";
import type { Papel } from "@/lib/tipos-app";

export type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
export type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

export async function executar<T extends object>(f: (u: Sessao) => Promise<R<T>>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    const r = await f(u);
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos" };
    return { ok: false, erro: mensagemSegura(e, "Algo deu errado. Tente de novo.") };
  }
}

async function papelAtual(u: Sessao): Promise<Papel | null> {
  const { data } = await u.supabase.rpc("papel_atual");
  return (data as Papel | null) ?? null;
}

export async function exigirPapel(u: Sessao, permitidos: Papel[]) {
  const p = await papelAtual(u);
  if (!p || !permitidos.includes(p)) {
    throw new ErroVisivel(permitidos.includes("editor") ? "Seu acesso é só de leitura nesta empresa." : "Só administradores podem fazer isso.");
  }
  return p;
}

export function erroBanco(error: { code?: string; message?: string } | null, duplicado = "Já existe um item com esse nome.") {
  if (!error) return;
  if (error.code === "23505") throw new ErroVisivel(duplicado);
  if (error.code === "P0001" && error.message) throw new ErroVisivel(error.message); // mensagens das nossas funções SQL
  if (error.code === "42501") throw new ErroVisivel("Você não tem permissão para isso.");
  throw new ErroVisivel("Não foi possível salvar.");
}
