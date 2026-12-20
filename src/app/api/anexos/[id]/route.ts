import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { abreNoNavegador } from "@/lib/anexos";
import { usuarioAtual } from "@/lib/supabase/server";

/**
 * Abre (ou baixa, com ?baixar=1) um anexo: confere a permissão pelo RLS e manda para um endereço
 * do armazenamento que vale por 1 minuto. O endereço desta rota pode ser guardado; sem login ele não abre nada.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  const u = await usuarioAtual();
  if (!u) return new NextResponse("Entre no Saldo para abrir este arquivo.", { status: 401 });
  const { data: a } = id.success
    ? await u.supabase.from("anexos").select("nome, tipo, caminho").eq("id", id.data).maybeSingle<{ nome: string; tipo: string; caminho: string | null }>()
    : { data: null };
  if (!a?.caminho) return new NextResponse("Arquivo não encontrado.", { status: 404 });
  const baixar = request.nextUrl.searchParams.get("baixar") === "1" || !abreNoNavegador(a.tipo);
  const { data, error } = await u.supabase.storage.from("anexos").createSignedUrl(a.caminho, 60, baixar ? { download: a.nome } : undefined);
  if (error) return new NextResponse("Arquivo não encontrado.", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { status: 307, headers: { "Cache-Control": "private, no-store" } });
}
