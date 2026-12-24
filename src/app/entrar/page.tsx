import type { Metadata } from "next";
import { Suspense } from "react";
import { PainelAcesso } from "./PainelAcesso";
import "./entrar.css";

export const metadata: Metadata = { title: "Entrar ou criar conta", description: "Entre no Saldo ou crie sua conta grátis: só um usuário e uma senha." };

const ERROS: Record<string, string> = {
  empresa: "Sua conta não está ligada a nenhuma empresa. Peça a um administrador para adicionar você.",
  link: "Esse link expirou ou já foi usado.",
  google: "Não foi possível entrar com o Google agora.",
};

async function Avisos({ searchParams }: { searchParams: PageProps<"/entrar">["searchParams"] }) {
  const sp = await searchParams;
  const erro = typeof sp.erro === "string" ? ERROS[sp.erro] : null;
  const excluida = sp.excluida === "1";
  const saiuDeTodos = sp.saiu === "todos";
  return (
    <>
      {excluida && (
        <p role="status" className="bg-superficie-2 rounded-xl p-3 text-sm">
          Sua conta e seus dados foram excluídos do site. As cópias de segurança automáticas que ainda os guardam são apagadas em até 8 semanas.
        </p>
      )}
      {saiuDeTodos && (
        <p role="status" className="bg-superficie-2 rounded-xl p-3 text-sm">
          Pronto: sua conta foi desconectada de todos os aparelhos. Se não reconhece algum acesso, troque a senha.
        </p>
      )}
      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-xl p-3 text-sm">
          {erro}
        </p>
      )}
    </>
  );
}

export default function Entrar({ searchParams }: PageProps<"/entrar">) {
  return (
    <PainelAcesso
      google={process.env.NEXT_PUBLIC_GOOGLE_ATIVO === "1"}
      avisos={
        <Suspense>
          <Avisos searchParams={searchParams} />
        </Suspense>
      }
    />
  );
}
