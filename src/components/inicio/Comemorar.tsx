"use client";

import { movimentoReduzido } from "@/lib/preferencias";
import { useEffect, useRef } from "react";

const CORES = ["var(--marca)", "var(--entrada)", "var(--invest)", "var(--alerta)", "var(--info)"];
const N = 36;

/**
 * Confete saindo do ponto onde está, na primeira vez que esta meta é batida neste mês (lembrado no aparelho).
 * Feito direto no DOM, fora da árvore do React, e removido sozinho em menos de 2 segundos.
 */
export function Comemorar({ chave }: { chave: string }) {
  const ancora = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const k = `saldo-comemorou:${chave}`;
    try {
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
    } catch {
      return;
    }
    // Vibrar só depois de algum toque na página (antes disso o navegador bloqueia e reclama).
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive) navigator.vibrate?.([12, 60, 18]);
    if (movimentoReduzido() || !ancora.current) return;
    const r = ancora.current.getBoundingClientRect();
    const caixa = document.createElement("div");
    caixa.className = "confete";
    caixa.setAttribute("aria-hidden", "true");
    caixa.style.left = `${r.left + r.width / 2}px`;
    caixa.style.top = `${r.top + r.height / 2}px`;
    for (let i = 0; i < N; i++) {
      // Espalha em leque para cima, sem sorteio: ângulos e distâncias variam pelo índice.
      const ang = -Math.PI / 2 + ((i / (N - 1)) * 2 - 1) * 1.25 + ((i % 3) - 1) * 0.08;
      const dist = 70 + ((i * 37) % 80);
      const p = document.createElement("i");
      p.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
      p.style.setProperty("--dy", `${Math.sin(ang) * dist}px`);
      p.style.setProperty("--giro", `${((i * 53) % 360) - 180}deg`);
      p.style.background = CORES[i % CORES.length];
      p.style.animationDelay = `${(i % 6) * 18}ms`;
      if (i % 4 === 0) p.style.borderRadius = "50%";
      caixa.appendChild(p);
    }
    document.body.appendChild(caixa);
    // Sem limpeza no desmontar: o confete termina sozinho mesmo se a tela mudar no meio.
    setTimeout(() => caixa.remove(), 1900);
  }, [chave]);

  return <span ref={ancora} className="inline-block size-0" aria-hidden />;
}
