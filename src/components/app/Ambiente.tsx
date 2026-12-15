"use client";

import { useEffect } from "react";

/**
 * Fundo vivo do site (luzes da marca + grade) e a luz que segue o mouse
 * dentro dos cartões (.card). Respeita "reduzir movimento" e telas de toque.
 */
export function Ambiente() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let quadro = 0;
    let ultimo: HTMLElement | null = null;
    const mover = (e: PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const card = (e.target as Element | null)?.closest?.<HTMLElement>(".card") ?? null;
        if (ultimo && ultimo !== card) {
          ultimo.style.removeProperty("--mx");
          ultimo.style.removeProperty("--my");
        }
        ultimo = card;
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    };
    document.addEventListener("pointermove", mover, { passive: true });
    return () => {
      document.removeEventListener("pointermove", mover);
      cancelAnimationFrame(quadro);
    };
  }, []);

  return (
    <div className="ambiente nao-imprimir" aria-hidden>
      <i />
      <i />
      <i />
      <b />
    </div>
  );
}
