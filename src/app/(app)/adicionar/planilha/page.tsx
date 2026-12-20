import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { exigirUsuario, listarCategorias, listarRegras } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { ImportarPlanilha } from "./ImportarPlanilha";

export const metadata: Metadata = { title: "Importar" };

async function Conteudo() {
  const { supabase } = await exigirUsuario();
  const [categorias, regras] = await Promise.all([listarCategorias(supabase), listarRegras(supabase)]);
  return <ImportarPlanilha hoje={hojeISO()} categorias={categorias.map((c) => c.nome)} regras={regras} />;
}

export default function Planilha() {
  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <Link href="/" className="text-texto-2 hover:text-texto inline-flex items-center gap-1 text-[13px]">
        <ChevronLeft className="size-4" aria-hidden /> Início
      </Link>
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight md:text-[32px]">Importar planilha ou extrato</h1>
        <p className="text-texto-2 text-[14px]">
          Excel (.xlsx), CSV ou OFX do seu banco, ou a planilha onde você já anota seus gastos. Você revisa tudo antes de salvar.{" "}
          <Link href="/contas" className="text-marca font-medium hover:underline">
            Para conferir com o banco, use Contas.
          </Link>
        </p>
      </div>
      <Suspense fallback={<EsqueletoPagina />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}
