"use client";

import { useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { ValorDestaque } from "@/components/ui/Valor";

const L = 300;
const A = 64;

/**
 * Saldo do mês com o caminho até ele: a linha mostra o saldo acumulado dia a dia.
 * Arrastar o dedo (ou passar o mouse) na linha troca o número grande pelo saldo daquele dia.
 */
export function SaldoVivo({
  centavos,
  serie,
  dias,
  nomeMes,
  children,
}: {
  centavos: number;
  /** Saldo acumulado ao fim de cada dia (índice 0 = dia 1), até hoje ou até o fim do mês. */
  serie: number[];
  dias: number;
  nomeMes: string;
  /** Linha de comparação com o mês anterior (some enquanto o dedo está no gráfico). */
  children?: ReactNode;
}) {
  const [dia, setDia] = useState<number | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const idGrad = `saldo-${useId().replace(/[^\w-]/g, "")}`;
  const temLinha = serie.length >= 2 && serie.some((v) => v !== 0);

  const min = Math.min(0, ...serie);
  const max = Math.max(0, ...serie);
  const faixa = max - min || 1;
  const x = (i: number) => (dias > 1 ? (i / (dias - 1)) * L : 0);
  const y = (v: number) => 6 + (1 - (v - min) / faixa) * (A - 12);
  const pontos = serie.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const linha = `M${pontos.join(" L")}`;
  const area = `${linha} L${x(serie.length - 1).toFixed(1)},${y(0).toFixed(1)} L0,${y(0).toFixed(1)} Z`;

  const ativo = dia !== null ? Math.min(dia, serie.length - 1) : serie.length - 1;
  const valor = dia !== null ? serie[ativo] : centavos;
  const pctX = (x(ativo) / L) * 100;
  const pctY = (y(serie[ativo] ?? 0) / A) * 100;

  function mover(e: PointerEvent) {
    const r = caixa.current?.getBoundingClientRect();
    if (!r || !temLinha) return;
    const i = Math.round(((e.clientX - r.left) / r.width) * (dias - 1));
    setDia(Math.max(0, Math.min(serie.length - 1, i)));
  }

  return (
    <>
      <h2 id="titulo-saldo" className="text-texto-2 relative text-[13px] font-medium">
        {dia !== null ? `Saldo em ${dia + 1} de ${nomeMes}` : `Saldo de ${nomeMes}`}
      </h2>
      <div className="saldo-caixa relative mt-1">
        <p
          className="numero-destaque saldo-numero leading-[1.1] font-bold tracking-tight"
          style={{ "--letras": formatarBRL(valor).length - 3 + 3 * 0.55 } as CSSProperties}
        >
          <ValorDestaque centavos={valor} contar={dia === null} />
        </p>
      </div>
      <div className="relative min-h-5">{dia === null ? children : <p className="text-texto-3 text-[13px]">Arraste para ver outros dias</p>}</div>

      {temLinha && (
        <div
          ref={caixa}
          className="relative mt-3 -mb-1 h-16 cursor-crosshair touch-pan-y select-none"
          onPointerMove={mover}
          onPointerDown={mover}
          onPointerLeave={() => setDia(null)}
          onPointerUp={(e) => e.pointerType !== "mouse" && setDia(null)}
          onPointerCancel={() => setDia(null)}
          role="img"
          aria-label={`Saldo dia a dia: começou em ${formatarBRL(serie[0])} e está em ${formatarBRL(serie.at(-1)!)}.`}
        >
          <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={idGrad} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--marca)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--marca)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* Linha do zero: abaixo dela o mês está no vermelho */}
            {min < 0 && <line x1="0" x2={L} y1={y(0)} y2={y(0)} stroke="var(--borda-forte)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
            <path d={area} fill={`url(#${idGrad})`} className="saldo-area" />
            {/* Resto do mês: trilha pontilhada, "se nada mudar" */}
            {serie.length < dias && (
              <line
                x1={x(serie.length - 1)}
                x2={L}
                y1={y(serie.at(-1)!)}
                y2={y(serie.at(-1)!)}
                stroke="var(--texto-3)"
                strokeOpacity="0.5"
                strokeDasharray="1 5"
                strokeLinecap="round"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <path
              d={linha}
              fill="none"
              stroke="var(--marca)"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pathLength={1}
              className="linha-desenha"
            />
          </svg>
          {dia !== null && <span className="bg-borda-forte absolute inset-y-0 w-px" style={{ left: `${pctX}%` }} aria-hidden />}
          <span
            className="saldo-ponto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${pctX}%`, top: `${pctY}%` }}
            data-pulsa={dia === null}
            aria-hidden
          />
        </div>
      )}
    </>
  );
}
