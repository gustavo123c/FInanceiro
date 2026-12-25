"use client";

import Link from "next/link";
import { FileSpreadsheet, Plus } from "lucide-react";
import { useApp } from "@/components/app/contexto";

export function BotaoAdicionar({ rotulo = "Adicionar", className = "btn btn-primario" }: { rotulo?: string; className?: string }) {
  const { abrirAdicionar, podeEditar } = useApp();
  if (!podeEditar) return null;
  return (
    <button type="button" className={className} onClick={() => abrirAdicionar()}>
      <Plus className="size-4" strokeWidth={2.5} aria-hidden /> {rotulo}
    </button>
  );
}

export function EstadoVazio({ rotuloMes, temHistorico }: { rotuloMes: string; temHistorico: boolean }) {
  return (
    <section className="mx-auto max-w-xl py-14 text-center md:py-20">
      <h1 className="titulo-pagina">{temHistorico ? `Nada lançado em ${rotuloMes}` : "Comece pelo seu primeiro gasto"}</h1>
      <p className="text-texto-2 mx-auto mt-2 max-w-sm text-[14px]">
        Digite algo como <b className="text-texto">“uber 23,50 ontem”</b> ou importe a planilha do banco. O site organiza e calcula para você.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <BotaoAdicionar rotulo="Adicionar lançamento" />
        <Link href="/adicionar/planilha" className="btn btn-secundario">
          <FileSpreadsheet className="size-4" aria-hidden /> Importar planilha
        </Link>
      </div>
      <p className="text-texto-3 mt-6 text-[12px] max-lg:hidden">
        Atalho: aperte <kbd>N</kbd> em qualquer tela.
      </p>
    </section>
  );
}
