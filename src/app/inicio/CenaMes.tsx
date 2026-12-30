"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { DIA_NEGATIVO, HOJE, MES } from "./dados";
import { Numero } from "@/components/ui/Numero";

const ULTIMO = MES.length;
const TETO = Math.max(...MES.map((d) => d.saldo)) * 1.08;
const x = (dia: number) => ((dia - 1) / (ULTIMO - 1)) * 100;
const PISO = Math.min(0, ...MES.map((d) => d.saldo)) * 1.25;
const y = (saldo: number) => ((TETO - saldo) / (TETO - PISO)) * 100;
const caminho = (de: number, ate: number) =>
  MES.slice(de - 1, ate)
    .map((d, i) => `${i ? "L" : "M"}${x(d.dia).toFixed(2)},${y(d.saldo).toFixed(2)}`)
    .join("");
const CONTAS = MES.filter((d) => d.evento);

/** O mês inteiro numa linha: cheia até hoje, tracejada no que ainda vem. A pessoa anda pelos dias. */
export function CenaMes() {
  const [dia, setDia] = useState(DIA_NEGATIVO ?? ULTIMO);
  const [visto, setVisto] = useState(false);
  const grafico = useRef<HTMLDivElement>(null);
  const atual = MES[dia - 1];

  useEffect(() => {
    const el = grafico.current;
    if (!el) return;
    const vigia = new IntersectionObserver(
      ([i]) => {
        if (!i.isIntersecting) return;
        setVisto(true);
        vigia.disconnect();
      },
      { threshold: 0.35 },
    );
    vigia.observe(el);
    return () => vigia.disconnect();
  }, []);

  const andar = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setDia(Math.min(ULTIMO, Math.max(1, Math.round(((e.clientX - r.left) / r.width) * (ULTIMO - 1)) + 1)));
  };

  return (
    <section id="mes" className="cena-mes" aria-labelledby="titulo-mes">
      <div className="ini-largura mes-topo ao-rolar">
        <div>
          <h2 id="titulo-mes">
            Hoje é dia {HOJE}.
            <br />O dia {DIA_NEGATIVO} já preocupa.
          </h2>
          <p>O Saldo junta as contas que ainda vão cair com o seu ritmo de gasto e avisa antes de faltar. Passe pelos dias.</p>
        </div>
        <div className="mes-leitura">
          <p>
            Dia {dia}, {dia < HOJE ? "já foi" : dia === HOJE ? "hoje" : "previsto"}
            {atual.evento && <span>: {atual.evento}</span>}
          </p>
          <Numero centavos={atual.saldo} className={atual.saldo < 0 ? "text-perigo" : ""} />
        </div>
      </div>

      <div ref={grafico} className="mes-grafico" data-cursor="Passe pelos dias" data-visto={visto ? "" : undefined} onPointerMove={andar} onPointerDown={andar}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path className="mes-real" d={caminho(1, HOJE)} />
          <path className="mes-previsto" d={caminho(HOJE, ULTIMO)} />
        </svg>
        <div className="mes-zero" style={{ top: `${y(0)}%` }} aria-hidden />
        <div className="mes-cursor" style={{ transform: `translateX(${x(dia)}%)` }} aria-hidden />
        <div className="mes-ponto" style={{ transform: `translate(${x(dia)}%, ${y(atual.saldo)}%)` }} aria-hidden />
        <input
          type="range"
          min={1}
          max={ULTIMO}
          value={dia}
          onChange={(e) => setDia(Number(e.target.value))}
          aria-label="Dia do mês"
          aria-valuetext={`Dia ${dia}, saldo ${formatarBRL(atual.saldo)}`}
        />
      </div>
      <ul className="mes-contas" aria-hidden>
        {CONTAS.map((d) => (
          <li key={d.dia} style={{ left: `${x(d.dia)}%` }} data-perto={d.dia === dia ? "" : undefined}>
            {d.dia} <span>{d.evento}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
