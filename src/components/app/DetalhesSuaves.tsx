"use client";

import { useEffect } from "react";
import { anotarVizinhos } from "@/components/ui/movimento";

/** Todo <details> do site abre e fecha suave: o conteúdo surge (movimento.css) e o que está abaixo desliza até o novo lugar. */
export function DetalhesSuaves() {
  useEffect(() => {
    // Na descida o <details> ainda não mudou; no próximo quadro, já. O teclado também chega aqui como clique.
    const aoClicar = (e: MouseEvent) => {
      const d = (e.target as Element | null)?.closest?.("summary")?.parentElement;
      if (d instanceof HTMLDetailsElement) requestAnimationFrame(anotarVizinhos(d));
    };
    document.addEventListener("click", aoClicar, true);
    return () => document.removeEventListener("click", aoClicar, true);
  }, []);
  return null;
}
