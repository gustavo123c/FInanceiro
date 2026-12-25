"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { formatarCurto, type Mensal } from "@/lib/financas/analise";
import { mesCurto, rotuloMes } from "@/lib/financas/periodo";
import { Dica, GraficoOuTabela, Legenda, Tabela, escalaY, useLargura } from "./base";

const COR = { entradas: "var(--entrada)", gastos: "var(--serie-gasto)", saldo: "var(--marca)" };

/** Entradas x gastos por mês (barras lado a lado) com o saldo de cada mês (linha). Um eixo só, em R$. */
export function GraficoMensal({ meses }: { meses: Mensal[] }) {
  const [ref, largura, medido] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const altura = 240;
  const m = { t: 12, r: 8, b: 26, l: 60 };
  const w = Math.max(0, largura - m.l - m.r);
  const h = altura - m.t - m.b;
  const max = Math.max(1, ...meses.flatMap((x) => [x.entradas, x.saidas, x.saldo]));
  const min = Math.min(0, ...meses.map((x) => x.saldo));
  const pos = escalaY(max);
  const neg =
    min < 0
      ? escalaY(-min)
          .slice(1)
          .map((v) => -v)
      : [];
  const topo = pos[pos.length - 1];
  const fundo = neg.length ? neg[neg.length - 1] : 0;
  const y = (v: number) => m.t + ((topo - v) / (topo - fundo)) * h;
  const banda = meses.length ? w / meses.length : 0;
  const barra = Math.max(4, Math.min(22, banda * 0.28));
  const cx = (i: number) => m.l + banda * i + banda / 2;
  const zero = y(0);
  // Abaixo do zero o espaço costuma ser pouco: só entra o rótulo que não encosta no vizinho.
  const marcas = [...pos, ...neg.filter((v, i) => y(v) - zero > 18 && (i === neg.length - 1 || y(fundo) - y(v) > 18))];

  const linhaSaldo = meses.map((x, i) => `${i ? "L" : "M"}${cx(i).toFixed(1)},${y(x.saldo).toFixed(1)}`).join("");
  const retangulo = (x: number, v: number, cor: string) => {
    const altBarra = Math.abs(y(v) - zero);
    if (v <= 0) return null;
    const r = Math.min(4, barra / 2, altBarra);
    // Topo arredondado, base reta no zero
    return (
      <path
        d={`M${x},${zero} V${zero - altBarra + r} Q${x},${zero - altBarra} ${x + r},${zero - altBarra} H${x + barra - r} Q${x + barra},${zero - altBarra} ${x + barra},${zero - altBarra + r} V${zero} Z`}
        fill={cor}
      />
    );
  };

  const grafico = (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {
        <svg
          width={medido ? largura : "100%"}
          height={altura}
          viewBox={`0 0 ${largura} ${altura}`}
          preserveAspectRatio="xMinYMid meet"
          role="img"
          aria-label="Entradas, gastos e saldo por mês"
        >
          {marcas.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + w} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--borda-forte)" : "var(--grade)"} />
              <text x={m.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-[var(--texto-3)] text-[12px] tabular-nums">
                {formatarCurto(v)}
              </text>
            </g>
          ))}
          {meses.map((x, i) => (
            <g key={x.mes}>
              {hover === i && <rect x={m.l + banda * i + 2} y={m.t} width={banda - 4} height={h} rx={6} fill="var(--superficie-2)" />}
              {retangulo(cx(i) - barra - 1, x.entradas, COR.entradas)}
              {retangulo(cx(i) + 1, x.saidas, COR.gastos)}
              <text x={cx(i)} y={altura - 6} textAnchor="middle" className="fill-[var(--texto-3)] text-[12px]">
                {mesCurto(x.mes)}
              </text>
            </g>
          ))}
          <path d={linhaSaldo} fill="none" stroke={COR.saldo} strokeWidth={2} strokeLinejoin="round" />
          {meses.map((x, i) => (
            <circle key={x.mes} cx={cx(i)} cy={y(x.saldo)} r={hover === i ? 5 : 4} fill={COR.saldo} stroke="var(--superficie)" strokeWidth={2} />
          ))}
          {meses.map((x, i) => (
            <rect
              key={x.mes}
              x={m.l + banda * i}
              y={m.t}
              width={banda}
              height={h + m.b}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              role="img"
              tabIndex={0}
              aria-label={`${rotuloMes(x.mes)}: entradas ${formatarBRL(x.entradas)}, gastos ${formatarBRL(x.saidas)}, saldo ${formatarBRL(x.saldo)}`}
            />
          ))}
        </svg>
      }
      {hover !== null && meses[hover] && (
        <Dica x={cx(hover)} y={m.t} largura={largura}>
          <p className="mb-1 font-semibold">{rotuloMes(meses[hover].mes)}</p>
          {(
            [
              ["Entradas", meses[hover].entradas, COR.entradas],
              ["Gastos", meses[hover].saidas, COR.gastos],
              ["Saldo", meses[hover].saldo, COR.saldo],
            ] as const
          ).map(([r, v, c]) => (
            <p key={r} className="flex items-center justify-between gap-4">
              <span className="text-texto-2 flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: c }} aria-hidden /> {r}
              </span>
              <span className="valor">{formatarBRL(v)}</span>
            </p>
          ))}
        </Dica>
      )}
    </div>
  );

  return (
    <GraficoOuTabela
      titulo={
        <>
          <h2 className="titulo-secao">Estou ganhando mais do que gasto?</h2>
          <p className="text-texto-2 mt-0.5 text-[13px]">Entradas e gastos de cada mês, com o saldo que sobrou.</p>
        </>
      }
      grafico={
        <>
          {grafico}
          <div className="mt-2">
            <Legenda
              itens={[
                { rotulo: "Entradas", cor: COR.entradas },
                { rotulo: "Gastos", cor: COR.gastos },
                { rotulo: "Saldo", cor: COR.saldo, linha: true },
              ]}
            />
          </div>
        </>
      }
      tabela={
        <Tabela
          colunas={["Mês", "Entradas", "Gastos", "Investido", "Saldo"]}
          linhas={meses.map((x) => [rotuloMes(x.mes), formatarBRL(x.entradas), formatarBRL(x.saidas), formatarBRL(x.investido), formatarBRL(x.saldo)])}
        />
      }
    />
  );
}
