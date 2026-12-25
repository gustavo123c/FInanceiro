import { NextResponse } from "next/server";
import { ENDERECO } from "@/lib/endereco";
import { montarOpenapi } from "@/lib/api/openapi";

/** Pública: é só a documentação, sem dado de ninguém. */
export function GET() {
  return NextResponse.json(montarOpenapi(ENDERECO), { headers: { "Cache-Control": "public, max-age=3600" } });
}
