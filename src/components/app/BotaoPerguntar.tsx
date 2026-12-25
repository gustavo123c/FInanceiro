"use client";

import { Sparkles } from "lucide-react";
import { useApp } from "./contexto";

/** Botão que abre o "Pergunte" (usado no Início e nos Relatórios). */
export function BotaoPerguntar({ className = "btn btn-secundario" }: { className?: string }) {
  const { abrirAssistente } = useApp();
  return (
    <button type="button" onClick={abrirAssistente} className={className}>
      <Sparkles className="text-marca size-4" aria-hidden /> Pergunte
    </button>
  );
}
