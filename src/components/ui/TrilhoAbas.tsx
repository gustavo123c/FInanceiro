"use client";

import { useEffect, type ReactNode } from "react";
import { useIndicadorDeslizante } from "./Indicador";

/** Faixa de abas que rola de lado: a aba atual sempre começa à vista. Com `marca`, um sublinhado ou uma pílula desliza até ela. */
export function TrilhoAbas({
  rotulo,
  atual,
  marca,
  className,
  children,
}: {
  rotulo: string;
  atual: string;
  marca?: "linha" | "pilula";
  className: string;
  children: ReactNode;
}) {
  const { caixa, indicador } = useIndicadorDeslizante<HTMLElement>(atual, marca === "pilula", "[aria-current]");
  useEffect(() => {
    const faixa = caixa.current;
    const aba = faixa?.querySelector<HTMLElement>("[aria-current]");
    // Só a faixa se move: scrollIntoView rolaria a página inteira junto.
    if (faixa && aba) faixa.scrollTo({ left: aba.offsetLeft - (faixa.clientWidth - aba.offsetWidth) / 2 });
  }, [atual, caixa]);
  return (
    <nav ref={caixa} aria-label={rotulo} className={`relative ${className}`}>
      {marca && <span ref={indicador} className={`indicador-deslizante indicador-${marca}`} aria-hidden />}
      {children}
    </nav>
  );
}
