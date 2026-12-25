"use client";

import { useEffect } from "react";

/** Fecha um menu ao clicar fora dele ou apertar Esc. */
export function useFora(ref: React.RefObject<HTMLElement | null>, aberto: boolean, fechar: () => void) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fechar();
    const k = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("mousedown", f);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", f);
      document.removeEventListener("keydown", k);
    };
  }, [aberto, fechar, ref]);
}
