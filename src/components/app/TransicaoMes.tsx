"use client";

import { movimentoReduzido } from "@/lib/preferencias";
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
    // Na Visão geral quem anda é o anel do mês.
    if (!el || movimentoReduzido() || el.querySelector(".anel-area")) return;
    const lado = mes > de ? 1 : -1;
    el.animate(
      [
        { opacity: 0.35, transform: `translateX(${lado * 20}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [mes]);

  return null;
}
