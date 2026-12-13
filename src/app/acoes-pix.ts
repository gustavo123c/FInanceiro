"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { normalizarChave } from "@/lib/financas/pix";

type R = { ok: true } | { ok: false; erro: string };

const esquema = z.object({
  chave: z.string().trim().min(1, "Informe a chave Pix").max(77),
  nome: z.string().trim().min(2, "Informe o nome de quem recebe").max(60),
  cidade: z.string().trim().min(2, "Informe a cidade").max(40),
});

/** Chave Pix para gerar o "copia e cola" das cobranças. Fica visível só para você. */
export async function salvarPix(entrada: z.infer<typeof esquema>): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquema.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const chave = normalizarChave(p.data.chave);
  if (!chave) return { ok: false, erro: "Chave Pix inválida. Use CPF, CNPJ, celular com DDD, e-mail ou chave aleatória." };
  const { error } = await u.supabase
    .from("pix_recebedor")
    .upsert({ usuario_id: u.id, chave: chave.chave, nome: p.data.nome, cidade: p.data.cidade, atualizado_em: new Date().toISOString() });
  if (error) return { ok: false, erro: "Não foi possível salvar a chave Pix." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removerPix(): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const { error } = await u.supabase.from("pix_recebedor").delete().eq("usuario_id", u.id);
  if (error) return { ok: false, erro: "Não foi possível remover." };
  revalidatePath("/", "layout");
  return { ok: true };
}
