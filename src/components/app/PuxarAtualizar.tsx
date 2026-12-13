"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const PONTO = 64; // quanto puxar (px, já com a resistência) para atualizar
const MAX = 96;

/**
 * App instalado (sem a barra do navegador): puxar a tela para baixo, no topo, busca os dados de novo.
 * No navegador comum o próprio navegador já faz isso, então aqui fica desligado.
 */
export function PuxarAtualizar() {
  const router = useRouter();
  const [puxado, setPuxado] = useState(0);
  const [atualizando, iniciar] = useTransition();
  const inicio = useRef<{ x: number; y: number; vertical: boolean | null } | null>(null);
  const valor = useRef(0);

  useEffect(() => {
    const instalado = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!instalado) return;
    document.documentElement.style.overscrollBehaviorY = "contain";

    const bloqueado = (alvo: EventTarget | null) =>
      alvo instanceof Element && !!alvo.closest("dialog[open], [data-tela-cheia], .trilho, input, textarea, select, [data-sem-puxar]");

    const comecar = (e: TouchEvent) => {
      if (window.scrollY > 0 || e.touches.length !== 1 || bloqueado(e.target)) return;
      inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, vertical: null };
    };
    const mover = (e: TouchEvent) => {
      const s = inicio.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (s.vertical === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) s.vertical = Math.abs(dy) > Math.abs(dx) && dy > 0;
      if (!s.vertical || window.scrollY > 0) {
        if (s.vertical === false) inicio.current = null;
        return;
      }
      const antes = valor.current;
      valor.current = Math.min(MAX, Math.max(0, dy * 0.5));
      if (antes < PONTO && valor.current >= PONTO) navigator.vibrate?.(8);
      setPuxado(valor.current);
    };
    const soltar = () => {
      if (!inicio.current) return;
      inicio.current = null;
      if (valor.current >= PONTO) iniciar(() => router.refresh());
      valor.current = 0;
      setPuxado(0);
    };

    window.addEventListener("touchstart", comecar, { passive: true });
    window.addEventListener("touchmove", mover, { passive: true });
    window.addEventListener("touchend", soltar);
    window.addEventListener("touchcancel", soltar);
    return () => {
      window.removeEventListener("touchstart", comecar);
      window.removeEventListener("touchmove", mover);
      window.removeEventListener("touchend", soltar);
      window.removeEventListener("touchcancel", soltar);
    };
  }, [router]);

  const visivel = puxado > 4 || atualizando;
  const y = atualizando ? PONTO * 0.75 : puxado * 0.75;
  return (
    <div
      aria-hidden={!atualizando}
      role={atualizando ? "status" : undefined}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center lg:hidden"
      style={{
        top: "calc(env(safe-area-inset-top) + 8px)",
        transform: `translateY(${y}px)`,
        opacity: visivel ? Math.min(1, (atualizando ? PONTO : puxado) / PONTO) : 0,
        transition: puxado && !atualizando ? "none" : "transform 300ms var(--ease-saida), opacity 200ms",
      }}
    >
      <span className="bg-superficie border-borda-forte grid size-10 place-items-center rounded-full border shadow-lg">
        <RefreshCw
          className={`size-[18px] ${puxado >= PONTO || atualizando ? "text-marca" : "text-texto-2"} ${atualizando ? "animate-spin" : ""}`}
          style={atualizando ? undefined : { transform: `rotate(${puxado * 3.5}deg)` }}
        />
        {atualizando && <span className="sr-only">Atualizando</span>}
      </span>
    </div>
  );
}
