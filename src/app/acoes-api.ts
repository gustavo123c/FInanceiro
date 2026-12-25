"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sortearChave } from "@/lib/api/chave";
import { provarQueESou } from "@/lib/prova-senha";
import { erroDoBanco, registrarErro } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };

const nova = z.object({
  nome: z.string().trim().min(2, "Dê um nome para lembrar onde a chave é usada.").max(60),
  podeLancar: z.boolean(),
  dias: z.union([z.literal(30), z.literal(90), z.literal(365)]),
  senha: z.string().max(200),
});

/** Cria uma chave e a devolve uma única vez: o banco guarda só o resumo. Pede a senha, porque a chave abre os dados sem login. */
export async function criarChaveApi(entrada: z.infer<typeof nova>): Promise<R<{ chave: string }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = nova.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const { data: sessao } = await u.supabase.auth.getClaims();
  const recusa = await provarQueESou(sessao?.claims?.amr, u.email ?? "", p.data.senha);
  if (recusa) return { ok: false, erro: recusa };
  const { chave, inicio, resumo } = sortearChave();
  const { error } = await u.supabase.rpc("criar_chave_api", {
    p_nome: p.data.nome,
    p_inicio: inicio,
    p_resumo: resumo,
    p_pode_lancar: p.data.podeLancar,
    p_dias: p.data.dias,
  });
  if (error) {
    registrarErro("criar chave da API", error);
    return { ok: false, erro: erroDoBanco(error, "Não foi possível criar a chave agora. Tente de novo.") };
  }
  revalidatePath("/ajustes");
  return { ok: true, chave };
}

export async function desligarChaveApi(id: string): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const { data, error } = await u.supabase.rpc("desligar_chave_api", { p_id: z.uuid().parse(id) });
  if (error || !data) return { ok: false, erro: "Não foi possível desligar a chave. Atualize a página." };
  revalidatePath("/ajustes");
  return { ok: true };
}
