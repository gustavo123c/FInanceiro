import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Landmark } from "lucide-react";
import { z } from "zod";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Conciliacao } from "@/components/contas/Conciliacao";
import { conciliacaoDaConta, exigirUsuario } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";

export const metadata: Metadata = { title: "Conferir conta" };

async function Conteudo({ params }: { params: PageProps<"/contas/[id]">["params"] }) {
  const { supabase } = await exigirUsuario();
  const { id } = await params;
  const dados = z.uuid().safeParse(id).success ? await conciliacaoDaConta(supabase, id) : null;
  if (!dados) {
    return (
      <div className="solta vazio mx-auto max-w-[900px]">
        <span className="vazio-icone">
          <Landmark className="size-5" aria-hidden />
        </span>
        <h1 className="font-medium">Conta não encontrada</h1>
        <p className="text-texto-2 text-[13px]">Ela pode ser de outra empresa. Troque de empresa no menu ou escolha uma conta da lista.</p>
        <Link href="/contas" className="btn btn-secundario btn-sm mt-3">
          Ver as contas
        </Link>
      </div>
    );
  }
  return <Conciliacao key={id} {...dados} hoje={hojeISO()} />;
}

export default function PaginaConta({ params }: PageProps<"/contas/[id]">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo params={params} />
    </Suspense>
  );
}
