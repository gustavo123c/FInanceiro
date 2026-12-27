"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { formatarCurto } from "@/lib/financas/analise";
import { Dica, GraficoOuTabela, Legenda, Tabela, escalaY, useLargura } from "./base";

const COR_ATUAL = "var(--marca)";
const COR_MEDIA = "var(--texto-3)";

/** Gasto acumulado do mês (linha) vs. média dos meses anteriores (tracejada). */
export function GraficoRitmo({
  atual,
  media,
  dias,
  frase,
  rotuloMes,
  mesesComparados,
}: {
  atual: number[];
  media: number[] | null;
  dias: number;
  frase: string;
  rotuloMes: string;
  mesesComparados: number;
}) {
  const [ref, largura, medido] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const altura = 168;
  const m = { t: 8, r: 8, b: 22, l: 66 };
  const w = Math.max(0, largura - m.l - m.r);
  const h = altura - m.t - m.b;
  const max = Math.max(1, ...atual, ...(media ?? []));
  const marcas = escalaY(max);
  const topo = marcas[marcas.length - 1];
  const x = (d: number) => m.l + (dias <= 1 ? 0 : ((d - 1) / (dias - 1)) * w);
  const y = (v: number) => m.t + h - (v / topo) * h;
  const caminho = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const ticksX = [1, 8, 15, 22, dias].filter((d, i, a) => d <= dias && a.indexOf(d) === i && (d === dias || dias - d > 3));
  const rotuloMedia = `Média de ${mesesComparados} ${mesesComparados === 1 ? "mês" : "meses"}`;

  const grafico = (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {
        <svg
          width={medido ? largura : "100%"}
          height={altura}
          viewBox={`0 0 ${largura} ${altura}`}
          preserveAspectRatio="xMinYMid meet"
          role="img"
          aria-label={`Gasto acumulado em ${rotuloMes}. ${frase}`}
          onMouseMove={(e) => {
            const bx = e.currentTarget.getBoundingClientRect().left;
            const d = Math.round(((e.clientX - bx - m.l) / w) * (dias - 1)) + 1;
            setHover(Math.max(1, Math.min(dias, d)));
          }}
        >
          {marcas.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + w} y1={y(v)} y2={y(v)} stroke="var(--grade)" />
              <text x={m.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-[var(--texto-3)] text-[12px] tabular-nums">
                {formatarCurto(v)}
              </text>
            </g>
          ))}
          {ticksX.map((d) => (
            <text key={d} x={x(d)} y={altura - 4} textAnchor="middle" className="fill-[var(--texto-3)] text-[12px] tabular-nums">
              {d}
            </text>
          ))}
          {media && <path d={caminho(media)} fill="none" stroke={COR_MEDIA} strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" />}
          {atual.length > 0 && <path d={caminho(atual)} fill="none" stroke={COR_ATUAL} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {atual.length > 0 && (
            <circle cx={x(atual.length)} cy={y(atual[atual.length - 1])} r={4} fill={COR_ATUAL} stroke="var(--superficie)" strokeWidth={2} />
          )}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + h} stroke="var(--borda-forte)" />
              {hover <= atual.length && <circle cx={x(hover)} cy={y(atual[hover - 1])} r={4} fill={COR_ATUAL} stroke="var(--superficie)" strokeWidth={2} />}
              {media && <circle cx={x(hover)} cy={y(media[hover - 1])} r={4} fill={COR_MEDIA} stroke="var(--superficie)" strokeWidth={2} />}
            </g>
          )}
        </svg>
      }
      {hover !== null && (
        <Dica x={x(hover)} y={m.t} largura={largura}>
          <p className="mb-1 font-semibold">Dia {hover}</p>
          {hover <= atual.length && (
            <p className="flex justify-between gap-4">
              <span className="text-texto-2">Este mês</span>
              <span className="valor">{formatarBRL(atual[hover - 1])}</span>
            </p>
          )}
          {media && (
            <p className="flex justify-between gap-4">
              <span className="text-texto-2">{rotuloMedia}</span>
              <span className="valor">{formatarBRL(media[hover - 1])}</span>
            </p>
          )}
        </Dica>
      )}
    </div>
  );

  return (
    <GraficoOuTabela
      titulo={
        <>
          <h2 className="titulo-secao">{media ? "Estou gastando mais rápido que o normal?" : "Como o gasto cresceu no mês"}</h2>
          <p className="text-texto-2 mt-0.5 text-[13px]">{frase}</p>
        </>
      }
      grafico={
        <>
          {grafico}
          <div className="mt-2">
            <Legenda
              itens={[{ rotulo: "Este mês", cor: COR_ATUAL, linha: true }, ...(media ? [{ rotulo: rotuloMedia, cor: COR_MEDIA, tracejado: true }] : [])]}
            />
          </div>
        </>
      }
      tabela={
        <Tabela
          colunas={["Dia", "Este mês", ...(media ? [rotuloMedia] : [])]}
          linhas={Array.from({ length: dias }, (_, i) => [i + 1, i < atual.length ? formatarBRL(atual[i]) : "—", ...(media ? [formatarBRL(media[i])] : [])])}
        />
      }
    />
  );
}
