"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Faixa de abas que rola de lado: a aba atual sempre começa à vista. */
export function TrilhoAbas({ rotulo, atual, className, children }: { rotulo: string; atual: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const faixa = ref.current;
    const aba = faixa?.querySelector<HTMLElement>("[aria-current]");
    // Só a faixa se move: scrollIntoView rolaria a página inteira junto.
    if (faixa && aba) faixa.scrollLeft = aba.offsetLeft - faixa.offsetLeft - (faixa.clientWidth - aba.offsetWidth) / 2;
  }, [atual]);
  return (
    <nav ref={ref} aria-label={rotulo} className={className}>
      {children}
    </nav>
  );
}
