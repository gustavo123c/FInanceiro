"use client";

import { useState } from "react";
import { formatarCurto } from "@/lib/financas/analise";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { FaixaFluxo, Par } from "@/lib/financas/gerencial";
import { Dica, GraficoOuTabela, Legenda, Tabela, escalaY, useLargura } from "./base";

const COR = { entradas: "var(--entrada)", saidas: "var(--serie-gasto)", saldo: "var(--marca)" };
const total = (p: Par) => p.realizado + p.previsto;

/** Barras para cima (entradas) e para baixo (saídas), com o previsto mais claro; o saldo tem o seu quadro, na mesma linha do tempo. */
export function GraficoFluxo({ faixas, hoje }: { faixas: FaixaFluxo[]; hoje: string }) {
  const [ref, largura, medido] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const comSaldo = faixas.some((f) => f.saldo !== null);
  const m = { t: 22, r: 8, b: 24, l: 70 };
  const hSaldo = comSaldo ? 104 : 0;
  const topoBarras = m.t + (comSaldo ? hSaldo + 34 : 0);
  const hBarras = 150;
  const altura = topoBarras + hBarras + m.b;
  const w = Math.max(0, largura - m.l - m.r);
  const banda = faixas.length ? w / faixas.length : 0;
  const barra = Math.max(3, Math.min(22, banda * 0.6));
  const cx = (i: number) => m.l + banda * i + banda / 2;

  const maxE = escalaY(Math.max(1, ...faixas.map((f) => total(f.entradas))), 2).at(-1)!;
  const maxS = escalaY(Math.max(1, ...faixas.map((f) => total(f.saidas))), 2).at(-1)!;
  const zero = topoBarras + (maxE / (maxE + maxS)) * hBarras;
  const alt = (v: number) => (v / (maxE + maxS)) * hBarras;

  const saldos = faixas.map((f) => f.saldo ?? 0);
  const [minSaldo, maxSaldo] = [Math.min(0, ...saldos), Math.max(0, ...saldos)];
  const ySaldo = (v: number) => m.t + ((maxSaldo - v) / (maxSaldo - minSaldo || 1)) * hSaldo;
  // A faixa de hoje fecha o realizado: daí em diante a linha é previsão.
  const corte = faixas.findIndex((f) => f.fim >= hoje);
  const caminho = (de: number, ate: number) =>
    faixas
      .slice(de, ate + 1)
      .map((f, k) => `${k ? "L" : "M"}${cx(de + k).toFixed(1)},${ySaldo(f.saldo ?? 0).toFixed(1)}`)
      .join("");

  const coluna = (i: number, p: Par, cor: string, sentido: 1 | -1) => {
    const [r, v] = [alt(p.realizado), alt(p.previsto)];
    const folga = r > 0 && v > 3 ? 2 : 0;
    const y = (de: number, h: number) => (sentido === 1 ? zero - de - h : zero + de);
    const hv = Math.max(1, v - folga);
    return (
      <>
        {r > 0 && <rect x={cx(i) - barra / 2} y={y(0, r)} width={barra} height={r} rx={Math.min(2, r / 2)} fill={cor} />}
        {v > 0 && <rect x={cx(i) - barra / 2} y={y(r + folga, hv)} width={barra} height={hv} rx={Math.min(2, hv / 2)} fill={cor} opacity={0.4} />}
      </>
    );
  };
  const cabem = Math.max(1, Math.floor(w / 48));
  const passo = Math.ceil(faixas.length / cabem);
  const h = hover !== null ? faixas[hover] : undefined;
  const texto = (f: FaixaFluxo) =>
    `${f.rotulo}: entradas ${formatarBRL(total(f.entradas))}, saídas ${formatarBRL(total(f.saidas))}${f.saldo === null ? "" : `, saldo ${formatarBRL(f.saldo)}`}`;
  const eixo = (v: number, y: number, rotulo: string) => (
    <g key={`${y}`}>
      <line x1={m.l} x2={m.l + w} y1={y} y2={y} stroke={v === 0 ? "var(--borda-forte)" : "var(--grade)"} />
      <text x={m.l - 8} y={y} dy="0.32em" textAnchor="end" className="fill-[var(--texto-3)] text-[12px] tabular-nums">
        {rotulo}
      </text>
    </g>
  );
  const titulo = (y: number, t: string) => (
    <text x={m.l} y={y} className="fill-[var(--texto-2)] text-[12px] font-medium">
      {t}
    </text>
  );

  const grafico = (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        width={medido ? largura : "100%"}
        height={altura}
        viewBox={`0 0 ${largura} ${altura}`}
        preserveAspectRatio="xMinYMid meet"
        role="group"
        aria-label="Fluxo de caixa no período"
      >
        {h && <rect x={m.l + banda * hover!} y={m.t - 4} width={banda} height={topoBarras + hBarras - m.t + 4} rx={4} fill="var(--superficie-2)" />}
        {comSaldo && (
          <>
            {titulo(12, "Saldo em caixa")}
            {[...new Set([minSaldo, 0, maxSaldo])].map((v) => eixo(v, ySaldo(v), formatarCurto(v)))}
            {corte !== 0 && <path d={caminho(0, corte === -1 ? faixas.length : corte)} fill="none" stroke={COR.saldo} strokeWidth={2} strokeLinejoin="round" />}
            {corte !== -1 && (
              <path d={caminho(corte, faixas.length)} fill="none" stroke={COR.saldo} strokeWidth={2} strokeDasharray="4 4" strokeLinejoin="round" />
            )}
            {h && <circle cx={cx(hover!)} cy={ySaldo(h.saldo ?? 0)} r={4.5} fill={COR.saldo} stroke="var(--superficie)" strokeWidth={2} />}
            {titulo(topoBarras - 12, "Entradas e saídas")}
          </>
        )}
        {[maxE, 0, -maxS].map((v) => eixo(v, zero - alt(v), formatarCurto(Math.abs(v))))}
        {faixas.map((f, i) => (
          <g key={f.inicio}>
            {coluna(i, f.entradas, COR.entradas, 1)}
            {coluna(i, f.saidas, COR.saidas, -1)}
            {i % passo === 0 && (
              <text x={cx(i)} y={altura - 6} textAnchor="middle" className="fill-[var(--texto-3)] text-[12px]">
                {f.rotulo.slice(0, 7).replace(" a", "")}
              </text>
            )}
          </g>
        ))}
        {faixas.map((f, i) => (
          <rect
            key={f.inicio}
            x={m.l + banda * i}
            y={0}
            width={banda}
            height={altura}
            fill="transparent"
            role="img"
            tabIndex={0}
            aria-label={texto(f)}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
          />
        ))}
      </svg>
      {h && (
        <Dica x={cx(hover!)} y={m.t} largura={largura}>
          <p className="mb-1 font-semibold">{h.rotulo}</p>
          {(
            [
              ["Entradas realizadas", h.entradas.realizado],
              ["Entradas previstas", h.entradas.previsto],
              ["Saídas realizadas", h.saidas.realizado],
              ["Saídas previstas", h.saidas.previsto],
              ["Saldo no fim", h.saldo],
            ] as const
          ).map(
            ([r, v]) =>
              v !== null &&
              (v !== 0 || r === "Saldo no fim") && (
                <p key={r} className="flex items-center justify-between gap-4">
                  <span className="text-texto-2">{r}</span>
                  <span className="valor">{formatarBRL(v)}</span>
                </p>
              ),
          )}
        </Dica>
      )}
    </div>
  );

  return (
    <GraficoOuTabela
      titulo={
        <>
          <h2 className="titulo-secao">Fluxo de caixa</h2>
          <p className="text-texto-2 mt-0.5 text-[13px]">O que entrou e saiu, e o que está previsto.</p>
        </>
      }
      grafico={
        <>
          {grafico}
          <div className="mt-2">
            <Legenda
              itens={[
                { rotulo: "Entradas", cor: COR.entradas },
                { rotulo: "Saídas", cor: COR.saidas },
                { rotulo: "Mais claro: previsto", cor: `color-mix(in srgb, ${COR.saidas} 40%, transparent)` },
                ...(comSaldo
                  ? [
                      { rotulo: "Saldo", cor: COR.saldo, linha: true },
                      { rotulo: "Saldo previsto", cor: COR.saldo, tracejado: true },
                    ]
                  : []),
              ]}
            />
          </div>
        </>
      }
      tabela={
        <Tabela
          colunas={["Período", "Entradas", "Saídas", ...(comSaldo ? ["Saldo"] : [])]}
          linhas={faixas.map((f) => [
            f.rotulo,
            formatarBRL(total(f.entradas)),
            formatarBRL(total(f.saidas)),
            ...(f.saldo === null ? [] : [formatarBRL(f.saldo)]),
          ])}
        />
      }
    />
  );
}
