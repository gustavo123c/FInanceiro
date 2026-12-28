"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Um único indicador (pílula ou sublinhado) que desliza até a aba ativa, em vez de cada aba acender sozinha.
 * O alvo é o elemento com data-alvo-ativo="true" dentro da caixa. Com cobrir=true o indicador também
 * acompanha a altura e o topo do alvo (pílula); sem, só a posição horizontal e a largura (sublinhado).
 */
export function useIndicadorDeslizante<C extends HTMLElement = HTMLElement>(chave: unknown, cobrir = false) {
  const caixa = useRef<C>(null);
  const indicador = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const c = caixa.current;
    const ind = indicador.current;
    if (!c || !ind) return;
    const posicionar = (animar: boolean) => {
      const alvo = c.querySelector<HTMLElement>('[data-alvo-ativo="true"]');
      if (!alvo?.offsetWidth || alvo.closest("details:not([open])")) {
        ind.style.opacity = "0";
        return;
      }
      const rc = c.getBoundingClientRect();
      const ra = alvo.getBoundingClientRect();
      ind.style.transition = animar ? "" : "none";
      ind.style.opacity = "1";
      ind.style.transform = `translate(${ra.left - rc.left + c.scrollLeft}px, ${cobrir ? ra.top - rc.top + c.scrollTop : 0}px)`;
      ind.style.width = `${ra.width}px`;
      if (cobrir) ind.style.height = `${ra.height}px`;
    };
    posicionar(ind.dataset.pronto === "1");
    ind.dataset.pronto = "1";
    const ro = new ResizeObserver(() => posicionar(false));
    ro.observe(c);
    // Um grupo que abre ou fecha move o alvo sem mudar o tamanho da caixa ("toggle" não sobe: só dá para ouvir na descida).
    const aoAbrir = () => posicionar(false);
    c.addEventListener("toggle", aoAbrir, true);
    return () => {
      ro.disconnect();
      c.removeEventListener("toggle", aoAbrir, true);
    };
  }, [chave, cobrir]);
  return { caixa, indicador };
}
