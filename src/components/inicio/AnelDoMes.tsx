"use client";

import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { arcosDoMes, type ChaveDoMes, type TotaisDoMes } from "@/lib/financas/anel";
import { Numero } from "@/components/ui/Numero";

const R = 118;
const VOLTA = 2 * Math.PI * R;
/** As pontas são redondas e passam do fim do arco: o vão tem de caber nelas. */
const VAO = 34;

const COR: Record<ChaveDoMes, string> = {
  saldo: "var(--marca)",
  entradas: "var(--entrada)",
  saidas: "var(--tinta)",
  investido: "var(--invest)",
};

const pct = (f: number) => `${f > 0 && f < 0.01 ? "menos de 1" : Math.round(f * 100)}%`;

/**
 * O mês em um anel: o círculo é tudo o que entrou, dividido em gastos, investido e o que sobrou.
 * Quando se gasta mais do que entrou, o círculo passa a ser tudo o que saiu e a parte que faltou fica em vermelho.
 * Sem key={mes}: ao trocar de mês os arcos e o número andam do valor antigo para o novo.
 */
export function AnelDoMes({ nomeMes, totais, children }: { nomeMes: string; totais: TotaisDoMes; children?: ReactNode }) {
  const [ativa, setAtiva] = useState<ChaveDoMes>("saldo");
  const { partes, entrou, falta } = arcosDoMes(totais);
  const visiveis = partes.filter((p) => p.fracao > 0);
  const livre = VOLTA - (visiveis.length > 1 ? VAO * visiveis.length : 0);
  const tamanhos = partes.map((p) => (p.fracao > 0 ? Math.max(1, p.fracao * livre) : 0));
  const arcos = partes.map((p, i) => ({
    ...p,
    tamanho: tamanhos[i],
    inicio: tamanhos.slice(0, i).reduce((soma, t) => soma + (t > 0 ? t + VAO : 0), 0),
  }));

  const rotulo: Record<ChaveDoMes, string> = { saldo: falta > 0 ? "Faltou" : "Sobrou", entradas: "Entradas", saidas: "Gastos", investido: "Investido" };
  const valor = (c: ChaveDoMes) => (c === "saldo" ? Math.abs(totais.saldo) : totais[c]);
  const cor = (c: ChaveDoMes) => (c === "saldo" && falta > 0 ? "var(--perigo)" : COR[c]);

  // Entradas e o que faltou não são fatias: passam por cima do anel.
  const porCima = ativa === "entradas" ? { de: 0, ate: entrou } : ativa === "saldo" && falta > 0 ? { de: entrou, ate: 1 } : null;

  let nota: ReactNode = null;
  if (ativa === "saldo") nota = visiveis.length ? children : "Nada lançado neste mês";
  else if (ativa === "entradas") nota = totais.entradas > 0 ? "Tudo o que entrou no mês" : "Nada entrou neste mês";
  else if (totais.entradas > 0) nota = `${pct(valor(ativa) / totais.entradas)} do que entrou`;

  /** Pelo ângulo, e não pelo traço: com o dedo dá para errar o anel por alguns pixels. */
  function tocar(e: MouseEvent<HTMLDivElement>) {
    const caixa = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - caixa.left - caixa.width / 2;
    const y = e.clientY - caixa.top - caixa.height / 2;
    if (Math.hypot(x, y) < caixa.width * 0.28) return setAtiva("saldo");
    const onde = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;
    // Cada arco responde também por metade do vão de cada lado; o primeiro começa no topo, então a volta fecha nele.
    const ponto = onde * VOLTA > VOLTA - VAO / 2 ? 0 : onde * VOLTA;
    const parte = arcos.find((p) => p.tamanho > 0 && ponto <= p.inicio + p.tamanho + VAO / 2);
    if (parte) setAtiva(parte.chave);
  }

  return (
    <section className="anel-area" aria-label={`Resumo de ${nomeMes}`}>
      <div className="anel" onClick={tocar}>
        <svg viewBox="0 0 300 300" aria-hidden>
          {!visiveis.length && <circle className="anel-trilho" cx="150" cy="150" r={R} />}
          {arcos.map((p) => {
            const style: CSSProperties = {
              stroke: COR[p.chave],
              strokeDasharray: `${p.tamanho} ${VOLTA}`,
              strokeDashoffset: -p.inicio,
              strokeWidth: p.chave === ativa ? 32 : 18,
              opacity: p.fracao <= 0 ? 0 : porCima ? 0.22 : p.chave === ativa ? 1 : 0.45,
            };
            return <circle key={p.chave} className="anel-parte" cx="150" cy="150" r={R} style={style} />;
          })}
          <circle
            className="anel-parte"
            cx="150"
            cy="150"
            r={R}
            style={{
              stroke: ativa === "entradas" ? COR.entradas : "var(--perigo)",
              strokeDasharray: `${porCima ? Math.max(porCima.ate - porCima.de, 0) * VOLTA : 0} ${VOLTA}`,
              strokeDashoffset: -(porCima?.de ?? 0) * VOLTA,
              strokeWidth: 24,
              opacity: porCima && porCima.ate > porCima.de ? 1 : 0,
            }}
          />
        </svg>
        <div className="anel-meio">
          <h2>{`${rotulo[ativa]} em ${nomeMes}`}</h2>
          <p className="anel-numero" style={{ "--letras": formatarBRL(valor(ativa)).length } as CSSProperties}>
            <Numero centavos={valor(ativa)} className="valor" />
          </p>
        </div>
      </div>
      <div className="anel-lado">
        <p className="anel-nota" aria-live="polite">
          {nota}
        </p>
        <div className="anel-legenda">
          {(["saldo", "entradas", "saidas", "investido"] as const).map((c) => (
            <button key={c} type="button" aria-pressed={c === ativa} onClick={() => setAtiva(c)}>
              <i style={{ background: cor(c) }} aria-hidden />
              <span>{rotulo[c]}</span>
              <span className="valor">{formatarBRL(valor(c))}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
