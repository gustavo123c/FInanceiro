"use client";

import { Printer } from "lucide-react";

/** O papel não se toca: tudo o que está recolhido sai aberto. */
function imprimir() {
  document.querySelectorAll<HTMLDetailsElement>("main details").forEach((d) => (d.open = true));
  window.print();
}

/** Abre a impressão do navegador; "Salvar como PDF" gera o relatório (estilos em app/estilos/impressao.css). */
export function BotaoImprimir() {
  return (
    <button type="button" className="btn btn-secundario btn-sm nao-imprimir" onClick={imprimir}>
      <Printer className="size-4" aria-hidden /> <span className="max-md:sr-only">Imprimir / PDF</span>
    </button>
  );
}
