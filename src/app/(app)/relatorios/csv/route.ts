import { NextResponse, type NextRequest } from "next/server";
import { exigirUsuario } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { carregarGerencial, lerFiltroGerencial } from "@/lib/gerencial-dados";
import { csvDoRelatorio, lerRelatorio } from "@/lib/relatorios-csv";

/** Planilha do relatório com os mesmos filtros do endereço da página. Os dados saem com o acesso de quem pediu (RLS). */
export async function GET(req: NextRequest) {
  const { supabase, perfil } = await exigirUsuario();
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const hoje = hojeISO();
  const rel = lerRelatorio(sp.rel);
  const { filtro } = lerFiltroGerencial(sp, hoje);
  const dados = await carregarGerencial(supabase, filtro, perfil.modo_cartao, hoje);
  return new NextResponse(csvDoRelatorio(rel, dados, hoje), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${rel}-${filtro.inicio}-a-${filtro.fim}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
