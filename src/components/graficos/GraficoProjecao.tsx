"use client";

import { useId, useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { formatarCurto } from "@/lib/financas/analise";
import type { DiaProjetado } from "@/lib/financas/projecao";
import { Dica, GraficoOuTabela, Legenda, Tabela, useLargura } from "./base";

const COR = "var(--marca)";
const COR_NEG = "var(--perigo)";

/** Saldo do mês dia a dia: real até hoje (linha cheia) e previsto até o fim (tracejada). Abaixo de zero fica vermelho. */
export function GraficoProjecao({ dias, hoje, nomeDoMes }: { dias: DiaProjetado[]; hoje: number; nomeDoMes: string }) {
  const [ref, largura, medido] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const idClip = useId().replace(/:/g, "");
  const n = dias.length;
  const altura = 150;
  const m = { t: 10, r: 10, b: 22, l: 52 };
  const w = Math.max(0, largura - m.l - m.r);
  const h = altura - m.t - m.b;
  const valores = dias.map((d) => d.saldo);
  const max = Math.max(0, ...valores);
  const min = Math.min(0, ...valores);
  const folga = Math.max(1, (max - min) * 0.08);
  const topo = max + folga;
  const base = min - (min < 0 ? folga : 0);
  const x = (d: number) => m.l + (n <= 1 ? 0 : ((d - 1) / (n - 1)) * w);
  const y = (v: number) => m.t + h - ((v - base) / (topo - base || 1)) * h;
  const linha = (de: number, ate: number) =>
    dias
      .slice(de - 1, ate)
      .map((d, i) => `${i ? "L" : "M"}${x(d.dia).toFixed(1)},${y(d.saldo).toFixed(1)}`)
      .join("");
  const ticksX = [1, 8, 15, 22, n].filter((d, i, a) => a.indexOf(d) === i && (d === n || n - d > 3));
  const marcasY = [...new Set([max, 0, min].map((v) => Math.round(v)))];
  const atual = hover !== null ? dias[hover - 1] : null;

  const tracos = (cor: string) => (
    <>
      <path d={linha(1, hoje)} fill="none" stroke={cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {hoje < n && <path d={linha(hoje, n)} fill="none" stroke={cor} strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" />}
    </>
  );

  const grafico = (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        width={medido ? largura : "100%"}
        height={altura}
        viewBox={`0 0 ${largura} ${altura}`}
        preserveAspectRatio="xMinYMid meet"
        role="img"
        aria-label={`Saldo de ${nomeDoMes} dia a dia, real até o dia ${hoje} e previsto depois.`}
        onMouseMove={(e) => {
          const bx = e.currentTarget.getBoundingClientRect().left;
          const d = Math.round(((e.clientX - bx - m.l) / w) * (n - 1)) + 1;
          setHover(Math.max(1, Math.min(n, d)));
        }}
        onTouchStart={(e) => {
          const bx = e.currentTarget.getBoundingClientRect().left;
          const d = Math.round(((e.touches[0].clientX - bx - m.l) / w) * (n - 1)) + 1;
          setHover(Math.max(1, Math.min(n, d)));
        }}
      >
        <defs>
          <clipPath id={`${idClip}-pos`}>
            <rect x={0} y={0} width={largura} height={Math.max(0, y(0))} />
          </clipPath>
          <clipPath id={`${idClip}-neg`}>
            <rect x={0} y={y(0)} width={largura} height={Math.max(0, altura - y(0))} />
          </clipPath>
        </defs>
        {marcasY.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={m.l + w} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--borda-forte)" : "var(--grade)"} />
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
        <line x1={x(hoje)} x2={x(hoje)} y1={m.t} y2={m.t + h} stroke="var(--grade)" strokeDasharray="2 3" />
        <g clipPath={`url(#${idClip}-pos)`}>{tracos(COR)}</g>
        <g clipPath={`url(#${idClip}-neg)`}>{tracos(COR_NEG)}</g>
        {dias
          .filter((d) => d.eventos.length && d.dia >= hoje)
          .map((d) => (
            <circle key={d.dia} cx={x(d.dia)} cy={y(d.saldo)} r={4} fill="var(--superficie)" stroke={d.saldo < 0 ? COR_NEG : COR} strokeWidth={2} />
          ))}
        <circle cx={x(hoje)} cy={y(dias[hoje - 1].saldo)} r={4} fill={COR} stroke="var(--superficie)" strokeWidth={2} />
        {atual && (
          <g>
            <line x1={x(atual.dia)} x2={x(atual.dia)} y1={m.t} y2={m.t + h} stroke="var(--borda-forte)" />
            <circle cx={x(atual.dia)} cy={y(atual.saldo)} r={4} fill={atual.saldo < 0 ? COR_NEG : COR} stroke="var(--superficie)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {atual && (
        <Dica x={x(atual.dia)} y={m.t} largura={largura}>
          <p className="mb-1 font-semibold">
            Dia {atual.dia} · {atual.real ? (atual.dia === hoje ? "hoje" : "real") : "previsto"}
          </p>
          <p className="flex justify-between gap-4">
            <span className="text-texto-2">Saldo do mês</span>
            <span className={`valor ${atual.saldo < 0 ? "text-perigo" : ""}`}>{formatarBRL(atual.saldo)}</span>
          </p>
          {atual.eventos.map((e, i) => (
            <p key={i} className="text-texto-2 flex justify-between gap-4 text-[12px]">
              <span className="max-w-[10rem] truncate">{e.descricao}</span>
              <span className="valor">{formatarBRL(e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos, { sinal: true })}</span>
            </p>
          ))}
        </Dica>
      )}
    </div>
  );

  return (
    <GraficoOuTabela
      titulo={<h3 className="text-texto-2 text-[13px] font-medium">Saldo do mês, dia a dia</h3>}
      grafico={
        <>
          {grafico}
          <div className="mt-2">
            <Legenda
              itens={[
                { rotulo: "Até hoje", cor: COR, linha: true },
                { rotulo: "Previsto", cor: COR, tracejado: true },
                { rotulo: "Conta fixa", cor: COR },
              ]}
            />
          </div>
        </>
      }
      tabela={
        <Tabela
          colunas={["Dia", "Saldo", "", "Contas fixas"]}
          linhas={dias.map((d) => [
            d.dia,
            formatarBRL(d.saldo),
            d.real ? "real" : "previsto",
            d.eventos.map((e) => `${e.descricao} ${formatarBRL(e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos, { sinal: true })}`).join(", ") || "—",
          ])}
        />
      }
    />
  );
}
