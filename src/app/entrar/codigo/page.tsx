import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { ShieldCheck } from "lucide-react";
import { criarClienteServidor } from "@/lib/supabase/server";
import { sair } from "@/app/acoes-sessao";
import { FormCodigo } from "./FormCodigo";

export const metadata: Metadata = { title: "Código de verificação" };

/** Só chega aqui quem digitou a senha certa e tem a verificação em duas etapas ligada. */
async function Conferir() {
  await io(); // depende da sessão e do relógio: roda a cada visita
  const supabase = await criarClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/entrar");
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.nextLevel !== "aal2" || nivel.currentLevel === "aal2") redirect("/");
  return <FormCodigo />;
}

export default function Codigo() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-10">
      <div className="space-y-3">
        <span className="bg-marca text-superficie grid size-12 place-items-center rounded-2xl">
          <ShieldCheck className="size-6" />
        </span>
        <h1 className="text-3xl font-bold tracking-tight">Só mais um passo.</h1>
        <p className="text-texto-2">Abra o app autenticador no seu celular e digite o código de 6 números do Saldo.</p>
      </div>
      <Suspense>
        <Conferir />
      </Suspense>
      <form action={sair}>
        <button className="text-texto-2 hover:text-texto w-full text-center text-sm">Voltar e entrar com outra conta</button>
      </form>
    </main>
  );
}
