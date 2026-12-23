import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { cookieSeguro } from "@/lib/seguranca";
import { REDE, SUPABASE_CHAVE, SUPABASE_URL } from "@/lib/supabase/config";

const PUBLICAS = ["/entrar", "/auth", "/api/avisos"];

// Renova a sessão do Supabase e manda quem não está logado para /entrar.
export async function proxy(request: NextRequest) {
  // Se o Supabase devolver um link de e-mail para a URL do site (sem /auth/callback), encaminha.
  const code = request.nextUrl.searchParams.get("code");
  if (code && !request.nextUrl.pathname.startsWith("/auth")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    url.search = `?code=${encodeURIComponent(code)}`;
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_CHAVE, {
    ...REDE,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista, headers) {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) => response.cookies.set(name, value, cookieSeguro(options)));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  // Login fora do ar: segue para a página, que confere a sessão de novo e mostra "Tentar de novo" (nada é liberado aqui).
  if (isAuthRetryableFetchError(error)) return response;
  const logado = !!data?.claims?.sub;
  const { pathname } = request.nextUrl;

  if (!logado && !PUBLICAS.some((p) => pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = "";
    return NextResponse.redirect(url);
  }
  // Duas etapas ativas e só a senha digitada: vai para a tela do código (o banco também bloqueia os dados).
  if (logado && data?.claims?.aal !== "aal2" && !PUBLICAS.some((p) => pathname.startsWith(p))) {
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2") {
      const url = request.nextUrl.clone();
      url.pathname = "/entrar/codigo";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
