"use client";

import { useSyncExternalStore } from "react";
import { aplicarMovimento, assinarPreferencias, movimentoReduzido } from "@/lib/preferencias";

/** Liga ou desliga as animações do site. Com soQuandoParado, só aparece para quem está vendo a página parada. */
export function Animacoes({ soQuandoParado }: { soQuandoParado?: boolean }) {
  const reduzido = useSyncExternalStore(assinarPreferencias, movimentoReduzido, () => false);
  if (soQuandoParado && !reduzido) return null;
  return (
    <button type="button" className="ini-animacoes" onClick={() => aplicarMovimento(reduzido ? "completo" : "reduzido")}>
      {reduzido ? "Ligar animações" : "Desligar animações"}
    </button>
  );
}
