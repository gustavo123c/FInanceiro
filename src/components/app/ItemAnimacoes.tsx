"use client";

import { useSyncExternalStore } from "react";
import { Zap, ZapOff } from "lucide-react";
import { aplicarMovimento, assinarPreferencias, movimentoReduzido } from "@/lib/preferencias";

/** Item do menu da conta: liga ou desliga as animações do site neste navegador. */
export function ItemAnimacoes() {
  const reduzido = useSyncExternalStore(assinarPreferencias, movimentoReduzido, () => false);
  const Icone = reduzido ? Zap : ZapOff;
  return (
    <button type="button" role="menuitem" className="menu-item" onClick={() => aplicarMovimento(reduzido ? "completo" : "reduzido")}>
      <Icone className="text-texto-2 size-4" aria-hidden />
      <span className="flex-1">{reduzido ? "Ligar animações" : "Desligar animações"}</span>
    </button>
  );
}
