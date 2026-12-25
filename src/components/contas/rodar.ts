"use client";

import { useTransition } from "react";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";

export type Rodar = <T extends object>(f: () => Promise<({ ok: true } & T) | { ok: false; erro: string }>, depois?: (r: T) => void) => void;

/** Roda uma ação do servidor: trava os botões enquanto espera e mostra o motivo se falhar. */
export function useRodar(): [ocupado: boolean, rodar: Rodar] {
  const { toast } = useApp();
  const [ocupado, iniciar] = useTransition();
  function rodar<T extends object>(f: () => Promise<({ ok: true } & T) | { ok: false; erro: string }>, depois?: (r: T) => void) {
    iniciar(async () => {
      const r = await semQueda(f);
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else depois?.(r);
    });
  }
  return [ocupado, rodar];
}
