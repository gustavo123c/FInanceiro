import { Suspense } from "react";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { comoTrocarSenha } from "@/lib/senha";
import { usuarioAtual } from "@/lib/supabase/server";
import { FormNovaSenha } from "./FormNovaSenha";

async function Conteudo() {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar?erro=link");
  const { data } = await u.supabase.auth.getClaims();
  return <FormNovaSenha pedirAtual={comoTrocarSenha(data?.claims?.amr) === "pedir-atual"} />;
}

export default function NovaSenha() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-10">
      <div className="space-y-3">
        <span className="bg-marca text-superficie grid size-12 place-items-center rounded-2xl">
          <KeyRound className="size-6" />
        </span>
        <h1 className="text-3xl font-bold tracking-tight">Escolha sua senha</h1>
        <p className="text-texto-2">Daqui em diante, você entra com esta senha. Os outros aparelhos conectados vão precisar entrar de novo.</p>
      </div>
      <Suspense>
        <Conteudo />
      </Suspense>
    </main>
  );
}
