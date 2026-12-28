"use client";

import { useLayoutEffect, useRef } from "react";
import { movimentoReduzido } from "@/lib/preferencias";
import { CURVA, TEMPO } from "./movimento";

/**
 * Um único indicador (pílula ou sublinhado) que desliza até a aba ativa, em vez de cada aba acender sozinha.
 * Com cobrir=true ele também acompanha a altura e o topo do alvo (pílula); sem, só a posição horizontal e a largura (sublinhado).
 * O tamanho muda de uma vez; o caminho e o crescimento são transform, a partir de onde ele está (mesmo no meio do caminho).
 */
export function useIndicadorDeslizante<C extends HTMLElement = HTMLElement>(chave: unknown, cobrir = false, seletor = '[data-alvo-ativo="true"]') {
  const caixa = useRef<C>(null);
  const indicador = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const c = caixa.current;
    const ind = indicador.current;
    if (!c || !ind) return;
    const posicionar = (animar: boolean) => {
      const alvo = c.querySelector<HTMLElement>(seletor);
      if (!alvo?.offsetWidth || alvo.closest("details:not([open])")) {
        ind.style.opacity = "0";
        return;
      }
      const antes = animar && ind.style.opacity === "1" && !movimentoReduzido() ? ind.getBoundingClientRect() : null;
      for (const a of ind.getAnimations()) if (a.id === "indicador") a.cancel();
      // Pela posição no layout, e não na tela: a caixa pode estar no meio da entrada de uma janela.
      let x = 0;
      let y = 0;
      for (let e: HTMLElement | null = alvo; e && e !== c; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      if (!cobrir) y = 0;
      ind.style.opacity = "1";
      ind.style.transform = `translate(${x}px, ${y}px)`;
      ind.style.width = `${alvo.offsetWidth}px`;
      if (cobrir) ind.style.height = `${alvo.offsetHeight}px`;
      if (!antes?.width) return;
      const agora = ind.getBoundingClientRect();
      const de = `translate(${x + antes.left - agora.left}px, ${y + antes.top - agora.top}px) scale(${antes.width / agora.width}, ${antes.height / agora.height})`;
      ind.animate([{ transform: de }, { transform: ind.style.transform }], { duration: TEMPO, easing: CURVA, id: "indicador" });
    };
    posicionar(ind.dataset.pronto === "1");
    ind.dataset.pronto = "1";
    const ro = new ResizeObserver(() => posicionar(false));
    ro.observe(c);
    // Um grupo que abre ou fecha move o alvo sem mudar o tamanho da caixa ("toggle" não sobe: só dá para ouvir na descida).
    const aoAbrir = () => posicionar(true);
    c.addEventListener("toggle", aoAbrir, true);
    return () => {
      ro.disconnect();
      c.removeEventListener("toggle", aoAbrir, true);
    };
  }, [chave, cobrir, seletor]);
  return { caixa, indicador };
}
