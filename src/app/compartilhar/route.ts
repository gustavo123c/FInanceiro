import { NextResponse, type NextRequest } from "next/server";
import { avisoSemLancamento, lerComprovante, type ComprovanteLido } from "@/lib/financas/comprovante";
import { hojeISO } from "@/lib/financas/datas";
import { iaDisponivel, lerComprovanteComIA, reservarIA } from "@/lib/ia";
import { usuarioAtual } from "@/lib/supabase/server";

/**
 * Destino do "Compartilhar → Saldo" do celular (share_target do manifesto).
 * Lê o texto ou o arquivo do comprovante e abre o "Novo lançamento" já preenchido para conferir.
 * Nada é salvo aqui: o lançamento só existe quando a pessoa toca em Salvar.
 */
export async function POST(request: NextRequest) {
  const hoje = hojeISO();
  let lido: ComprovanteLido | null = null;
  let aviso: string | null = null;
  try {
    const form = await request.formData();
    const texto = ["titulo", "texto", "link"]
      .map((k) => form.get(k))
      .filter((v): v is string => typeof v === "string" && v.trim() !== "")
      .join("\n");
    const arquivo = form.get("arquivo");
    if (arquivo instanceof File && arquivo.size > 0) {
      const aceito = /^image\/|^application\/pdf$/.test(arquivo.type) && arquivo.size <= 8 * 1024 * 1024;
      const u = aceito && iaDisponivel() ? await usuarioAtual() : null;
      if (u && (await reservarIA(u.supabase))) {
        lido = await lerComprovanteComIA({ dados: Buffer.from(await arquivo.arrayBuffer()), tipo: arquivo.type }, hoje);
      }
      if (!lido)
        aviso = !aceito
          ? "Esse arquivo não é foto nem PDF de comprovante."
          : iaDisponivel()
            ? "Não consegui ler o comprovante. Preencha o valor."
            : "Ler foto de comprovante precisa da IA ligada (veja Ajustes). Preencha o valor.";
    }
    if (!lido && texto) lido = lerComprovante(texto, hoje);
    if (!lido && !aviso) aviso = avisoSemLancamento(texto) ?? "Não encontrei um valor no que foi compartilhado. Preencha à mão.";
  } catch {
    aviso = "Não consegui abrir o que foi compartilhado.";
  }

  const resposta = NextResponse.redirect(new URL("/?compartilhado=1", request.url), 303);
  // Cookie curto, lido e apagado pela tela inicial (evita pôr os dados do comprovante na URL).
  resposta.cookies.set("saldo-compartilhado", JSON.stringify({ lido, aviso }), {
    path: "/",
    maxAge: 300,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
  });
  return resposta;
}

export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/", request.url));
}
