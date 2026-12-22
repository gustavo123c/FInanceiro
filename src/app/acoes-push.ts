"use server";

import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { enviarPush, pushDisponivel } from "@/lib/push";
import { servicoDePush } from "@/lib/seguranca";

type R = { ok: true; mensagem?: string } | { ok: false; erro: string };

const esquema = z.object({
  endpoint: z.string().max(1000).refine(servicoDePush),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(4).max(100) }),
});

/** Guarda a inscrição deste aparelho para receber os avisos. */
export async function inscreverPush(inscricao: unknown, aparelho: string): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquema.safeParse(inscricao);
  if (!p.success) return { ok: false, erro: "Este navegador mandou uma inscrição inválida." };
  const { error } = await u.supabase.rpc("registrar_inscricao_push", {
    p_endpoint: p.data.endpoint,
    p_p256dh: p.data.keys.p256dh,
    p_auth: p.data.keys.auth,
    p_aparelho: aparelho.slice(0, 80),
  });
  if (error) return { ok: false, erro: "Não foi possível ligar as notificações." };
  return { ok: true };
}

export async function cancelarPush(endpoint: string): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  await u.supabase.from("inscricoes_push").delete().eq("endpoint", endpoint);
  return { ok: true };
}

/** Manda um aviso de teste para os aparelhos do próprio usuário. */
export async function enviarTestePush(): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  if (!pushDisponivel()) return { ok: false, erro: "As notificações ainda não foram configuradas no servidor." };
  const { data } = await u.supabase.from("inscricoes_push").select("endpoint, p256dh, auth");
  if (!data?.length) return { ok: false, erro: "Nenhum aparelho com notificação ligada." };
  let ok = 0;
  for (const i of data) {
    const r = await enviarPush(i, {
      titulo: "Notificações ligadas",
      corpo: "É assim que o Saldo vai te avisar de contas a vencer e limites.",
      url: "/ajustes#notificacoes",
      tag: "teste",
    });
    if (r === "ok") ok++;
    if (r === "expirada") await u.supabase.from("inscricoes_push").delete().eq("endpoint", i.endpoint);
  }
  return ok
    ? { ok: true, mensagem: ok === 1 ? "Aviso de teste enviado" : `Aviso de teste enviado para ${ok} aparelhos` }
    : { ok: false, erro: "Não consegui enviar. Desligue e ligue de novo." };
}
