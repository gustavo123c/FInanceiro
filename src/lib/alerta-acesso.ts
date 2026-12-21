import "server-only";
import { createClient } from "@supabase/supabase-js";
import { aparelhoDoNavegador } from "./aparelho";
import { enviarPush, pushDisponivel, type InscricaoPush } from "./push";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";

/**
 * Avisa nos aparelhos com notificação ligada que alguém entrou na conta.
 * Roda depois da resposta do login (after), então nunca atrasa nem derruba o login.
 */
export async function alertarNovoAcesso(usuarioId: string, userAgent: string | null, precisaCodigo: boolean) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || !pushDisponivel()) return;
  const db = createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await db.rpc("inscricoes_do_usuario", { p_segredo: segredo, p_usuario: usuarioId });
  const inscricoes = (data ?? []) as InscricaoPush[];
  if (!inscricoes.length) return;
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const aparelho = aparelhoDoNavegador(userAgent);
  const mensagem = {
    titulo: precisaCodigo ? "Alguém digitou sua senha" : "Novo acesso à sua conta",
    corpo: precisaCodigo
      ? `${aparelho}, às ${hora}. Ainda falta o código do seu celular. Não foi você? Troque a senha.`
      : `${aparelho}, às ${hora}. Não foi você? Toque para sair de todos os aparelhos.`,
    url: "/ajustes#seguranca",
    tag: "novo-acesso",
  };
  await Promise.all(inscricoes.map((i) => enviarPush(i, mensagem)));
}
