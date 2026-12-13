"use client";

import { useEffect, useRef } from "react";
import { useMes } from "./navegacao";

/** Ao trocar de mês, a tela nova entra deslizando do lado certo: mês seguinte pela direita, anterior pela esquerda. */
export function TransicaoMes() {
  const { mes } = useMes();
  const anterior = useRef(mes);

  useEffect(() => {
    const de = anterior.current;
    anterior.current = mes;
    if (de === mes) return;
    const el = document.getElementById("conteudo");
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lado = mes > de ? 1 : -1;
    el.animate(
      [
        { opacity: 0.35, transform: `translateX(${lado * 28}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }, [mes]);

  return null;
}
