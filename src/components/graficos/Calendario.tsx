"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { diaDaSemana } from "@/lib/financas/datas";
import { rotuloDiaLongo } from "@/lib/financas/periodo";
import { GraficoOuTabela, Tabela, useLargura } from "./base";

const NIVEIS = [0.18, 0.36, 0.56, 0.78, 1];
const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Calendário de calor: cada quadrado é um dia, mais escuro = gastou mais. Uma cor só (intensidade). */
export function Calendario({ dias, hoje }: { dias: { data: string; gasto: number }[]; hoje: string }) {
  const [ref, largura] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  if (!dias.length) return null;

  const offset = diaDaSemana(dias[0].data);
  const semanas = Math.ceil((offset + dias.length) / 7);
  const max = Math.max(...dias.map((d) => d.gasto));
  const esquerda = 18;
  const gap = 3;
  const celula = Math.max(8, Math.min(36, Math.floor((largura - esquerda - gap * semanas) / semanas)));
  const nivel = (g: number) => (g <= 0 || max <= 0 ? -1 : Math.min(4, Math.floor((g / max) * 4.999)));
  const total = dias.reduce((s, d) => s + d.gasto, 0);
  const comGasto = dias.filter((d) => d.gasto > 0).length;
  const semGasto = dias.filter((d) => d.data <= hoje && d.gasto <= 0).length;

  const grafico = (
    <div ref={ref} className="relative overflow-x-auto" onMouseLeave={() => setHover(null)}>
      {
        <svg
          width={esquerda + semanas * (celula + gap)}
          height={7 * (celula + gap)}
          role="img"
          aria-label={`Gasto por dia: ${comGasto} dias com gasto, ${semGasto} sem gastar`}
        >
          {SEMANA.map((l, i) =>
            i % 2 === 1 || celula >= 14 ? (
              <text key={i} x={0} y={i * (celula + gap) + celula / 2} dy="0.32em" className="fill-[var(--texto-3)] text-[12px] md:text-[10px]">
                {l}
              </text>
            ) : null,
          )}
          {dias.map((d, i) => {
            const pos = offset + i;
            const x = esquerda + Math.floor(pos / 7) * (celula + gap);
            const y = (pos % 7) * (celula + gap);
            const n = nivel(d.gasto);
            const futuro = d.data > hoje;
            return (
              <rect
                key={d.data}
                x={x}
                y={y}
                width={celula}
                height={celula}
                rx={Math.min(4, celula / 4)}
                fill={n < 0 ? "var(--superficie-2)" : "var(--marca)"}
                fillOpacity={n < 0 ? (futuro ? 0.4 : 1) : NIVEIS[n]}
                stroke={hover?.i === i ? "var(--texto)" : "none"}
                strokeWidth={1.5}
                onMouseEnter={() => setHover({ i, x: x + celula / 2, y })}
              />
            );
          })}
        </svg>
      }
      {hover && (
        <div
          role="status"
          className="bg-superficie pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg px-3 py-2 text-[12px] whitespace-nowrap shadow-[var(--sombra-flutuante)]"
          style={{ left: hover.x, top: hover.y - 6 }}
        >
          <p className="font-semibold">{rotuloDiaLongo(dias[hover.i].data, hoje)}</p>
          <p className="valor text-texto-2">{dias[hover.i].gasto > 0 ? formatarBRL(dias[hover.i].gasto) : "Nenhum gasto"}</p>
        </div>
      )}
    </div>
  );

  const ultimo = dias[dias.length - 1].data;
  return (
    <GraficoOuTabela
      titulo={
        <>
          <h2 className="titulo-secao">Em que dias eu mais gasto?</h2>
          <p className="text-texto-2 mt-0.5 text-[13px]">
            {semGasto} {semGasto === 1 ? "dia" : "dias"} sem gastar
            {comGasto ? ` · média de ${formatarBRL(Math.round(total / comGasto))} nos dias com gasto` : ""}
          </p>
        </>
      }
      grafico={
        <>
          {grafico}
          <div className="text-texto-3 mt-2 flex items-center gap-1.5 text-[12px]">
            Menos
            <span className="bg-superficie-2 size-2.5 rounded-[3px]" />
            {NIVEIS.map((o) => (
              <span key={o} className="bg-marca size-2.5 rounded-[3px]" style={{ opacity: o }} />
            ))}
            Mais
          </div>
        </>
      }
      tabela={
        <Tabela
          colunas={["Dia", "Gasto"]}
          linhas={dias.filter((d) => d.data <= (ultimo < hoje ? ultimo : hoje)).map((d) => [rotuloDiaLongo(d.data, hoje), formatarBRL(d.gasto)])}
        />
      }
    />
  );
}
