"use client";

import { movimentoReduzido } from "@/lib/preferencias";
import { useEffect, useRef } from "react";
import { CURVA, TEMPO } from "@/components/ui/movimento";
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
    if (!el || movimentoReduzido()) return;
    const lado = mes > de ? 1 : -1;
    el.animate(
      [
        { opacity: 0, transform: `translateX(${lado * 12}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: TEMPO, easing: CURVA },
    );
  }, [mes]);

  return null;
}
