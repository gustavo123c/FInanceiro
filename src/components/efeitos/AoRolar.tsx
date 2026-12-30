"use client";

import { useEffect, useRef } from "react";
import { ArrowUp } from "lucide-react";
import { deslizarAte } from "./deslizar";

/**
 * O que depende da rolagem: avisa a barra fixa que a página saiu do topo (`html[data-rolou]`) e mostra o botão de
 * voltar depois de uma tela inteira, com um aro que diz o quanto já se leu.
 */
export function AoRolar({ className = "" }: { className?: string }) {
  const botao = useRef<HTMLButtonElement>(null);
  const aro = useRef<SVGCircleElement>(null);

  useEffect(() => {
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const total = document.documentElement.scrollHeight - innerHeight;
      document.documentElement.toggleAttribute("data-rolou", scrollY > 12);
      const longe = scrollY > innerHeight * 0.9;
      if (botao.current) {
        botao.current.toggleAttribute("data-visivel", longe);
        botao.current.tabIndex = longe ? 0 : -1;
      }
      if (longe) aro.current?.setAttribute("stroke-dashoffset", String(1 - Math.min(1, scrollY / Math.max(1, total))));
    };
    const rolar = () => {
      quadro ||= requestAnimationFrame(medir);
    };
    medir();
    addEventListener("scroll", rolar, { passive: true });
    addEventListener("resize", rolar, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      removeEventListener("scroll", rolar);
      removeEventListener("resize", rolar);
      document.documentElement.removeAttribute("data-rolou");
    };
  }, []);

  return (
    <button
      ref={botao}
      type="button"
      tabIndex={-1}
      aria-label="Voltar ao topo"
      className={`voltar-topo nao-imprimir ${className}`}
      onClick={() => {
        botao.current?.blur();
        deslizarAte(0);
      }}
    >
      <svg viewBox="0 0 48 48" aria-hidden>
        <circle cx="24" cy="24" r="22" className="voltar-trilho" />
        <circle ref={aro} cx="24" cy="24" r="22" pathLength={1} strokeDasharray="1" strokeDashoffset="1" className="voltar-aro" />
      </svg>
      <ArrowUp className="size-5" strokeWidth={2.2} aria-hidden />
    </button>
  );
}
