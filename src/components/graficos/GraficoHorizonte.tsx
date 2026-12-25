"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { formatarCurto } from "@/lib/financas/analise";
import type { DiaHorizonte } from "@/lib/financas/horizonte";
import { Dica, GraficoOuTabela, Legenda, Tabela, useLargura } from "./base";

const COR = "var(--marca)";
const COR_COMPRA = "var(--tinta)";
const curta = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

/** Saldo previsto dia a dia. Com uma compra em teste, uma segunda linha (tracejada) mostra como ficaria. */
export function GraficoHorizonte({ dias, compra }: { dias: DiaHorizonte[]; compra: DiaHorizonte[] | null }) {
  const [ref, largura, medido] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = dias.length;
  const altura = 176;
  const m = { t: 10, r: 10, b: 24, l: 72 };
  const w = Math.max(0, largura - m.l - m.r);
  const h = altura - m.t - m.b;
  const valores = [...dias, ...(compra ?? [])].map((d) => d.saldo);
  const max = Math.max(0, ...valores);
  const min = Math.min(0, ...valores);
  const folga = Math.max(1, (max - min) * 0.08);
  const topo = max + folga;
  const base = min < 0 ? min - folga : 0;
  const x = (i: number) => m.l + (i / (n - 1)) * w;
  const y = (v: number) => m.t + h - ((v - base) / (topo - base)) * h;
  const caminho = (l: DiaHorizonte[]) => l.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.saldo).toFixed(1)}`).join("");
  const marcasX = [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1];
  // Zero sempre aparece; as pontas somem se ficarem coladas nele.
  const marcasY = [0, ...[max, min].filter((v) => Math.abs(y(v) - y(0)) > 16)];
  const i = hover === null ? null : Math.min(hover, n - 1);
  const mirar = (clientX: number, alvo: SVGSVGElement) =>
    setHover(Math.max(0, Math.min(n - 1, Math.round(((clientX - alvo.getBoundingClientRect().left - m.l) / w) * (n - 1)))));

  const grafico = (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        width={medido ? largura : "100%"}
        height={altura}
        viewBox={`0 0 ${largura} ${altura}`}
        preserveAspectRatio="xMinYMid meet"
        role="img"
        aria-label={`Saldo previsto de hoje até ${curta(dias[n - 1].data)}. A tabela traz os números.`}
        onMouseMove={(e) => mirar(e.clientX, e.currentTarget)}
        onTouchStart={(e) => mirar(e.touches[0].clientX, e.currentTarget)}
      >
        {min < 0 && <rect x={m.l} y={y(0)} width={w} height={m.t + h - y(0)} fill="var(--perigo-suave)" />}
        {marcasY.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={m.l + w} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--borda-forte)" : "var(--grade)"} />
            <text x={m.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-[var(--texto-3)] text-[12px] tabular-nums">
              {formatarCurto(v)}
            </text>
          </g>
        ))}
        {marcasX.map((d, k) => (
          <text
            key={d}
            x={x(d)}
            y={altura - 5}
            textAnchor={k === 0 ? "start" : k === 3 ? "end" : "middle"}
            className="fill-[var(--texto-3)] text-[12px] tabular-nums"
          >
            {k === 0 ? "Hoje" : curta(dias[d].data)}
          </text>
        ))}
        <path d={caminho(dias)} fill="none" stroke={COR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {compra && <path d={caminho(compra)} fill="none" stroke={COR_COMPRA} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />}
        {i !== null && (
          <g>
            <line x1={x(i)} x2={x(i)} y1={m.t} y2={m.t + h} stroke="var(--borda-forte)" />
            <circle cx={x(i)} cy={y(dias[i].saldo)} r={4} fill={COR} stroke="var(--fundo)" strokeWidth={2} />
            {compra && <circle cx={x(i)} cy={y(compra[i].saldo)} r={4} fill={COR_COMPRA} stroke="var(--fundo)" strokeWidth={2} />}
          </g>
        )}
      </svg>
      {i !== null && (
        <Dica x={x(i)} y={m.t} largura={largura}>
          <p className="mb-1 font-semibold">{i === 0 ? "Hoje" : curta(dias[i].data)}</p>
          <p className="flex justify-between gap-4">
            <span className="text-texto-2">Saldo previsto</span>
            <span className="valor">{formatarBRL(dias[i].saldo)}</span>
          </p>
          {compra && (
            <p className="flex justify-between gap-4">
              <span className="text-texto-2">Com a compra</span>
              <span className="valor">{formatarBRL(compra[i].saldo)}</span>
            </p>
          )}
          {dias[i].eventos.slice(0, 4).map((e, k) => (
            <p key={k} className="text-texto-2 flex justify-between gap-4">
              <span className="max-w-[10rem] truncate">{e.descricao}</span>
              <span className="valor">{formatarBRL(e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos, { sinal: true })}</span>
            </p>
          ))}
          {dias[i].eventos.length > 4 && <p className="text-texto-3">e mais {dias[i].eventos.length - 4}</p>}
        </Dica>
      )}
    </div>
  );

  return (
    <GraficoOuTabela
      titulo={
        compra ? (
          <Legenda
            itens={[
              { rotulo: "Como está", cor: COR, linha: true },
              { rotulo: "Com a compra", cor: COR_COMPRA, tracejado: true },
            ]}
          />
        ) : (
          <span className="text-texto-2 text-[13px]">Saldo previsto, dia a dia</span>
        )
      }
      grafico={grafico}
      tabela={
        <Tabela
          colunas={["Dia", "Saldo previsto", ...(compra ? ["Com a compra"] : [])]}
          linhas={dias.map((d, k) => [k ? curta(d.data) : "Hoje", formatarBRL(d.saldo), ...(compra ? [formatarBRL(compra[k].saldo)] : [])])}
        />
      }
    />
  );
}
