import { NextResponse } from "next/server";
import { io } from "next/cache";
import { cliente } from "@/lib/limite-login";
import { registrarErro } from "@/lib/seguranca";

/** O site e o banco respondem? 200 ou 503. `copia`: a cópia semanal está em dia? Consultado pelo robô do GitHub (.github/workflows/vigia.yml) e depois de cada publicação. */
export async function GET() {
  await io(); // sempre na hora, nunca do cache
  const versao = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.RENDER_GIT_COMMIT ?? "").slice(0, 7) || null;
  const db = cliente();
  const [{ data, error }, copia] = await Promise.all([db.rpc("no_ar"), db.rpc("backup_em_dia")]);
  if (error) registrarErro("saúde", error);
  const ok = !error && data === true;
  return NextResponse.json(
    { ok, banco: ok ? "responde" : "não responde", copia: copia.error ? null : copia.data === true, versao },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
