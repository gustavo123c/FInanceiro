import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { montarAvisos, type DadosAvisoUsuario } from "@/lib/financas/avisos";
import { enviarPush, pushDisponivel } from "@/lib/push";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";

export const maxDuration = 60;

function autorizado(req: NextRequest, segredo: string) {
  const recebido = Buffer.from(req.headers.get("authorization") ?? "");
  const esperado = Buffer.from(`Bearer ${segredo}`);
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}

/**
 * Chamado todo dia às 8h (Vercel Cron, ver vercel.json). Busca no banco quem tem notificação ligada,
 * monta os avisos do dia e envia só os que ainda não foram enviados.
 */
export async function GET(req: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || !autorizado(req, segredo)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  const db = createClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Backup semanal (o banco decide se já passou uma semana). Também mantém o projeto ativo todo dia.
  const backup = await db.rpc("backup_semanal", { p_segredo: segredo });
  if (!pushDisponivel()) return NextResponse.json({ erro: "notificações não configuradas", backup: backup.data ?? null }, { status: 503 });
  const { data, error } = await db.rpc("dados_avisos", { p_segredo: segredo });
  if (error) return NextResponse.json({ erro: "falha ao ler os dados" }, { status: 500 });

  let enviados = 0;
  let expiradas = 0;
  for (const u of (data ?? []) as DadosAvisoUsuario[]) {
    const avisos = montarAvisos(u);
    if (!avisos.length || !u.inscricoes?.length) continue;
    const { data: novas } = await db.rpc("registrar_avisos", { p_segredo: segredo, p_usuario: u.usuario_id, p_chaves: avisos.map((a) => a.chaves[0]) });
    const enviar = avisos.filter((a) => (novas as string[] | null)?.includes(a.chaves[0]));
    // Chaves "irmãs" (ex.: estourou o limite → não avisar os 80% depois).
    const irmas = enviar.flatMap((a) => a.chaves.slice(1));
    if (irmas.length) await db.rpc("registrar_avisos", { p_segredo: segredo, p_usuario: u.usuario_id, p_chaves: irmas });
    for (const a of enviar) {
      for (const i of u.inscricoes) {
        const r = await enviarPush(i, { titulo: a.titulo, corpo: a.corpo, url: a.url, tag: a.tag });
        if (r === "ok") enviados++;
        if (r === "expirada") {
          expiradas++;
          await db.rpc("remover_inscricao_push", { p_segredo: segredo, p_endpoint: i.endpoint });
        }
      }
    }
  }
  return NextResponse.json({ ok: true, enviados, expiradas, backup: backup.data ?? null });
}
