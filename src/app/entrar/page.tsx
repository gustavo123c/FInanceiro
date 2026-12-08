import { Suspense } from "react";
import { Wallet } from "lucide-react";
import { FormEntrar } from "./FormEntrar";
import { entrarComGoogle } from "../acoes";

const ERROS: Record<string, string> = {
  link: "Esse link expirou ou já foi usado. Peça um novo.",
  google: "Não foi possível entrar com o Google agora.",
};

async function Avisos({ searchParams }: { searchParams: PageProps<"/entrar">["searchParams"] }) {
  const sp = await searchParams;
  const erro = typeof sp.erro === "string" ? ERROS[sp.erro] : null;
  const excluida = sp.excluida === "1";
  return (
    <>
      {excluida && (
        <p role="status" className="rounded-xl bg-superficie-2 p-3 text-sm">Sua conta e todos os seus dados foram excluídos.</p>
      )}
      {erro && <p role="alert" className="rounded-xl bg-perigo-suave p-3 text-sm text-perigo">{erro}</p>}
    </>
  );
}

export default function Entrar({ searchParams }: PageProps<"/entrar">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-10">
      <div className="space-y-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-marca text-superficie">
          <Wallet className="size-6" />
        </span>
        <h1 className="text-3xl font-bold tracking-tight">Seus gastos, sem planilha.</h1>
        <p className="text-texto-2">Mande o print do Pix, o extrato ou digite “uber 20,93”. O site organiza o resto.</p>
      </div>

      <Suspense>
        <Avisos searchParams={searchParams} />
      </Suspense>

      <div className="space-y-4">
        <FormEntrar />
        {process.env.NEXT_PUBLIC_GOOGLE_ATIVO === "1" && (
          <>
        <div className="flex items-center gap-3 text-sm text-texto-3">
          <span className="h-px flex-1 bg-borda" /> ou <span className="h-px flex-1 bg-borda" />
        </div>
        <form action={entrarComGoogle}>
          <button className="btn btn-secundario w-full border border-borda">
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
              <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z" />
            </svg>
            Entrar com Google
          </button>
        </form>
          </>
        )}
      </div>

      <p className="text-center text-xs text-texto-3">
        Seus dados ficam só com você. Nada de senha: enviamos um link de acesso por e-mail.
      </p>
    </main>
  );
}
