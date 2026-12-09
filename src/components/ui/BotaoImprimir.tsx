"use client";

import { Printer } from "lucide-react";

/** Abre a impressão do navegador; "Salvar como PDF" gera o relatório (estilos de impressão em globals.css). */
export function BotaoImprimir() {
  return (
    <button type="button" className="btn btn-secundario btn-sm nao-imprimir" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden /> Imprimir / PDF
    </button>
  );
}
