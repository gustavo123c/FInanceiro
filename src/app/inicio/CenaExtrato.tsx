"use client";

import { useEffect, useRef, useState } from "react";
import { useInclinar } from "@/components/ui/inclinar";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { EXTRATO, GRUPOS, TOTAL_EXTRATO } from "./dados";

const PASSOS = [
  { titulo: "O banco escreve assim.", texto: "Baixe o extrato no aplicativo do banco e envie. Serve OFX, CSV ou Excel." },
  { titulo: "O Saldo põe cada gasto no lugar.", texto: "Cada linha ganha uma categoria. Corrigiu uma? Ele lembra na próxima." },
  { titulo: "E o mês cabe em seis linhas.", texto: "Você vê para onde o dinheiro foi, do maior para o menor." },
];

/** As linhas do extrato são as mesmas do começo ao fim: elas ganham categoria e depois entram no total dela. */
export function CenaExtrato() {
  const [passo, setPasso] = useState(0);
  const passos = useRef<HTMLDivElement>(null);
  const { area, objeto } = useInclinar<HTMLDivElement>({ x: 4, y: 6 });

  useEffect(() => {
    const vigia = new IntersectionObserver((itens) => itens.forEach((i) => i.isIntersecting && setPasso(Number((i.target as HTMLElement).dataset.passo))), {
      rootMargin: "-55% 0px -45% 0px",
    });
    passos.current?.querySelectorAll("[data-passo]").forEach((el) => vigia.observe(el));
    return () => vigia.disconnect();
  }, []);

  return (
    <section className="cena-extrato ini-largura" aria-label="Do extrato do banco ao resumo do mês">
      <div ref={area} className="extrato-folha" data-passo-atual={passo} aria-hidden>
        <div ref={objeto} className="extrato-area">
          <div className="extrato-giro">
            <i className="extrato-papel" />
            {EXTRATO.map((l, i) => {
              const grupo = GRUPOS.findIndex((g) => g.nome === l.categoria);
              return (
                <div key={l.texto} className="extrato-linha" style={{ "--i": i, "--g": grupo } as React.CSSProperties}>
                  <span className="extrato-texto">{l.texto}</span>
                  <span className="extrato-cat">
                    <i style={{ background: l.cor }} />
                    {l.categoria}
                  </span>
                  <span className="extrato-valor">{formatarBRL(l.valor)}</span>
                </div>
              );
            })}
            {GRUPOS.map((g, i) => (
              <div key={g.nome} className="extrato-grupo" style={{ "--g": i, "--c": g.cor } as React.CSSProperties}>
                <span>
                  <i style={{ background: g.cor }} />
                  {g.nome}
                </span>
                <span className="extrato-valor">{formatarBRL(g.total)}</span>
                <b style={{ "--parte": g.total / GRUPOS[0].total } as React.CSSProperties} />
              </div>
            ))}
          </div>
        </div>
        <p className="extrato-total">
          <span>Total</span>
          <span>{formatarBRL(TOTAL_EXTRATO)}</span>
        </p>
      </div>

      <div ref={passos} className="extrato-passos">
        {PASSOS.map((p, i) => (
          <div key={p.titulo} data-passo={i} data-ativo={i === passo ? "" : undefined}>
            <h2>{p.titulo}</h2>
            <p>{p.texto}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
