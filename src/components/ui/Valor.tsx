"use client";

import { useEffect, useRef, useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { TipoMovimento } from "@/lib/financas/tipos";

/** Valor de uma transação: gasto "− R$ 20,93" na cor do texto; entrada "+ R$ 65,00" verde. */
export function ValorTransacao({ tipo, centavos, className = "" }: { tipo: TipoMovimento; centavos: number; className?: string }) {
  const txt =
    tipo === "entrada" ? formatarBRL(centavos, { sinal: true }) : tipo === "saida" ? formatarBRL(-centavos) : formatarBRL(centavos);
  const cor = tipo === "entrada" ? "text-entrada" : tipo === "saida" ? "text-texto" : "text-texto-2";
  return <span className={`valor font-medium ${cor} ${className}`}>{txt}</span>;
}

/** Subtotal de um dia/grupo (já com sinal: negativo = gastou mais do que entrou). */
export function ValorLiquido({ centavos, className = "" }: { centavos: number; className?: string }) {
  return (
    <span className={`valor ${centavos > 0 ? "text-entrada" : "text-texto-2"} ${className}`}>
      {centavos === 0 ? formatarBRL(0) : formatarBRL(centavos, { sinal: true })}
    </span>
  );
}

function separar(centavos: number) {
  const t = formatarBRL(centavos);
  const i = t.lastIndexOf(",");
  return [t.slice(0, i), t.slice(i)];
}

/** Número de destaque com centavos menores e contagem de 0 até o valor (respeita movimento reduzido). */
export function ValorDestaque({ centavos, className = "", contar = true }: { centavos: number; className?: string; contar?: boolean }) {
  const [mostrado, setMostrado] = useState(centavos);
  const anterior = useRef<number | null>(null);

  useEffect(() => {
    const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const de = anterior.current ?? 0;
    anterior.current = centavos;
    if (!contar || reduzido || de === centavos) {
      setMostrado(centavos);
      return;
    }
    const inicio = performance.now();
    const dur = 650;
    let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      setMostrado(Math.round(de + (centavos - de) * e));
      if (p < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [centavos, contar]);

  const [inteiro, cent] = separar(mostrado);
  return (
    <span className={`valor ${className}`} aria-label={formatarBRL(centavos)}>
      <span aria-hidden>
        {inteiro}
        <span className="text-[0.55em] font-medium opacity-70">{cent}</span>
      </span>
    </span>
  );
}
