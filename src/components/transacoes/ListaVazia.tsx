"use client";

import Link from "next/link";
import { CheckCheck, FileSpreadsheet, Inbox, SearchX } from "lucide-react";
import { useApp } from "@/components/app/contexto";
import { BotaoAdicionar } from "@/components/inicio/Interativos";

/** A lista sem nada: por causa dos filtros, porque a fila acabou, ou porque o mês ainda não tem lançamento. */
export function ListaVazia({ motivo, rotuloMes, aoLimpar }: { motivo: "filtro" | "fila" | "mes"; rotuloMes: string; aoLimpar: () => void }) {
  const { podeEditar } = useApp();
  const Icone = motivo === "filtro" ? SearchX : motivo === "fila" ? CheckCheck : Inbox;
  return (
    <div className="solta vazio">
      <span className="vazio-icone">
        <Icone className="size-5" aria-hidden />
      </span>
      <p className="font-medium">
        {motivo === "filtro" ? "Nenhum lançamento com esses filtros" : motivo === "fila" ? "Nada esperando aqui" : `Nada lançado em ${rotuloMes.toLowerCase()}`}
      </p>
      {motivo === "filtro" && <p className="text-texto-2 max-w-sm text-[13px]">Tente outro termo ou limpe os filtros.</p>}
      {motivo === "mes" && (
        <p className="text-texto-2 max-w-sm text-[13px]">
          {podeEditar ? "Escreva algo como “mercado 80” ou traga a planilha do banco." : "Quando alguém registrar lançamentos, eles aparecem aqui."}
        </p>
      )}
      {motivo === "filtro" && (
        <button type="button" onClick={aoLimpar} className="btn btn-secundario mt-3">
          Limpar filtros
        </button>
      )}
      {motivo === "mes" && podeEditar && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <BotaoAdicionar rotulo="Adicionar lançamento" />
          <Link href="/adicionar/planilha" className="btn btn-secundario">
            <FileSpreadsheet className="size-4" aria-hidden /> Importar planilha
          </Link>
        </div>
      )}
    </div>
  );
}
