import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";
import { destinoSeguro } from "@/lib/seguranca";

// Só em desenvolvimento: entra no usuário de teste para revisar telas sem e-mail.
// Em produção (ou sem DEV_LOGIN_SENHA) responde 404.
export async function GET(request: NextRequest) {
  const email = process.env.DEV_LOGIN_EMAIL;
  const senha = process.env.DEV_LOGIN_SENHA;
  if (process.env.NODE_ENV === "production" || !email || !senha) {
    return new NextResponse("Não encontrado", { status: 404 });
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  const destino = destinoSeguro(request.nextUrl.searchParams.get("next"));
  if (error) return new NextResponse("Falha no login de teste", { status: 500 });
  return NextResponse.redirect(new URL(destino, request.url));
}
