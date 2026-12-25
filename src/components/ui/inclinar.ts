"use client";

import { useEffect, useRef } from "react";
import { movimentoReduzido } from "@/lib/preferencias";

const RIGIDEZ = 130;
const FREIO = 17;

/**
 * Objeto 3D que acompanha o mouse. A inclinação passa por uma mola, então tem peso e pode mudar de rumo no meio.
 * O elemento guarda a pose de descanso em --rx e --ry (CSS); aqui só entra o desvio em volta dela.
 * Só com mouse: no toque o objeto fica na pose de descanso.
 */
export function useInclinar<T extends HTMLElement>({ x = 6, y = 9 }: { x?: number; y?: number } = {}) {
  const area = useRef<HTMLDivElement>(null);
  const objeto = useRef<T>(null);

  useEffect(() => {
    const a = area.current;
    const o = objeto.current;
    if (!a || !o || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const alvo = { x: 0, y: 0 };
    const pos = { x: 0, y: 0 };
    const vel = { x: 0, y: 0 };
    let quadro = 0;
    let antes = 0;

    const passo = (agora: number) => {
      const dt = Math.min(0.032, (agora - antes) / 1000);
      antes = agora;
      let parado = true;
      for (const e of ["x", "y"] as const) {
        vel[e] += (RIGIDEZ * (alvo[e] - pos[e]) - FREIO * vel[e]) * dt;
        pos[e] += vel[e] * dt;
        if (Math.abs(vel[e]) > 0.02 || Math.abs(alvo[e] - pos[e]) > 0.02) parado = false;
      }
      if (parado) Object.assign(pos, alvo);
      const naPose = parado && alvo.x === 0 && alvo.y === 0;
      o.style.transform = naPose ? "" : `rotateX(calc(var(--rx) + ${pos.x.toFixed(2)}deg)) rotateY(calc(var(--ry) + ${pos.y.toFixed(2)}deg))`;
      quadro = parado ? 0 : requestAnimationFrame(passo);
    };
    const ir = (nx: number, ny: number) => {
      alvo.x = nx;
      alvo.y = ny;
      if (quadro) return;
      antes = performance.now();
      quadro = requestAnimationFrame(passo);
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || movimentoReduzido()) return;
      const r = a.getBoundingClientRect();
      ir((0.5 - (e.clientY - r.top) / r.height) * 2 * x, ((e.clientX - r.left) / r.width - 0.5) * 2 * y);
    };
    const sair = () => ir(0, 0);
    a.addEventListener("pointermove", mover, { passive: true });
    a.addEventListener("pointerleave", sair);
    return () => {
      a.removeEventListener("pointermove", mover);
      a.removeEventListener("pointerleave", sair);
      cancelAnimationFrame(quadro);
      o.style.transform = "";
    };
  }, [x, y]);

  return { area, objeto };
}
