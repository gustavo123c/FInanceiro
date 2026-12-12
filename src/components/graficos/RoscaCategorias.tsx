"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";

export interface FatiaCategoria {
  categoria: string;
  total: number;
  cor: string;
}

const MAX_FATIAS = 6;
const RAIO = 42;
const ESPESSURA = 12;
const CIRC = 2 * Math.PI * RAIO;
const VAO = 1.6; // espaço entre fatias, na cor do fundo

/**
 * Rosca de gastos por categoria. As 5 maiores aparecem sozinhas; o resto vira "Outras".
 * Tocar ou passar o mouse numa fatia mostra nome, valor e % no centro.
 * A lista abaixo do gráfico (na página) é a legenda e a versão em tabela.
 */
export function RoscaCategorias({ itens, total }: { itens: FatiaCategoria[]; total: number }) {
  const [ativa, setAtiva] = useState<number | null>(null);
  if (total <= 0 || itens.length === 0) return null;

  const ordenadas = [...itens].sort((a, b) => b.total - a.total);
  const fatias =
    ordenadas.length > MAX_FATIAS
      ? [
          ...ordenadas.slice(0, MAX_FATIAS - 1),
          { categoria: "Outras", total: ordenadas.slice(MAX_FATIAS - 1).reduce((s, c) => s + c.total, 0), cor: "var(--texto-3)" },
        ]
      : ordenadas;

  const arcos = fatias.map((f, i) => {
    const frac = f.total / total;
    const inicio = fatias.slice(0, i).reduce((s, x) => s + x.total, 0) / total;
    const comprimento = Math.max(0, frac * CIRC - (fatias.length > 1 ? VAO : 0));
    return { ...f, frac, inicio, comprimento };
  });

  const sel = ativa === null ? null : arcos[ativa];
  const descricao = arcos.map((a) => `${a.categoria} ${Math.round(a.frac * 100)}%`).join(", ");

  return (
    <div className="flex justify-center" onPointerLeave={() => setAtiva(null)}>
      <div className="relative size-[188px] md:size-[200px]">
        <svg viewBox="0 0 100 100" className="rosca-gira size-full -rotate-90" role="img" aria-label={`Gastos por categoria: ${descricao}.`}>
          <circle cx="50" cy="50" r={RAIO} fill="none" stroke="var(--superficie-2)" strokeWidth={ESPESSURA} />
          {arcos.map((a, i) => (
            <circle
              key={a.categoria}
              cx="50"
              cy="50"
              r={RAIO}
              fill="none"
              stroke={a.cor}
              strokeWidth={ativa === i ? ESPESSURA + 3 : ESPESSURA}
              strokeDasharray={`${a.comprimento} ${CIRC}`}
              strokeDashoffset={-a.inicio * CIRC}
              opacity={ativa === null || ativa === i ? 1 : 0.35}
              className="cursor-pointer transition-[opacity,stroke-width] duration-150"
              onPointerEnter={() => setAtiva(i)}
              onClick={() => setAtiva(ativa === i ? null : i)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center" aria-live="polite">
          <div className="max-w-[120px]">
            <p className="text-texto-2 truncate text-[12px]">{sel ? sel.categoria : "Gastos"}</p>
            <p className="valor text-[17px] font-semibold">{formatarBRL(sel ? sel.total : total)}</p>
            {sel && <p className="tabular text-texto-3 text-[12px]">{Math.round(sel.frac * 100)}% do total</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
