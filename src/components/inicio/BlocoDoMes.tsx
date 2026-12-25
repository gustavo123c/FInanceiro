"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { movimentoReduzido } from "@/lib/preferencias";
import { useInclinar } from "@/components/ui/inclinar";
import { Numero } from "@/components/ui/Numero";

export type ChaveFolha = "saldo" | "entradas" | "saidas" | "investido";
export interface FolhaDoBloco {
  chave: ChaveFolha;
  rotulo: string;
  centavos: number;
  /** Acumulado ao fim de cada dia (índice 0 = dia 1), até hoje ou até o fim do mês. */
  serie: number[];
}
type Virada = { folha: FolhaDoBloco; mes: string; sentido: "sai" | "volta" };

/** A última folha vista neste navegador. Só é escrita em efeito: no servidor fica sempre vazia. */
let ultima: { mes: string; nomeMes: string; folha: FolhaDoBloco } | null = null;

const L = 300;
const A = 64;

/**
 * O mês como um bloco de folhas em 3D: saldo, entradas, gastos e investido, uma atrás da outra.
 * Tocar numa aba vira a folha da frente por cima do bloco; trocar de mês também vira, para o lado do calendário.
 * As quatro somas ficam sempre à vista nas abas. Use key={mes}: cada mês é um bloco novo.
 */
export function BlocoDoMes({
  mes,
  nomeMes,
  dias,
  folhas,
  children,
}: {
  mes: string;
  nomeMes: string;
  dias: number;
  folhas: FolhaDoBloco[];
  /** Comparação com o mês anterior, na folha do saldo. */
  children?: ReactNode;
}) {
  const { area, objeto } = useInclinar<HTMLDivElement>();
  const [ativa, setAtiva] = useState<ChaveFolha>(() => ultima?.folha.chave ?? "saldo");
  const [primeira, setPrimeira] = useState(() => ultima === null);
  const [virada, setVirada] = useState<Virada | null>(() =>
    ultima && ultima.mes !== mes && !movimentoReduzido() ? { folha: ultima.folha, mes: ultima.nomeMes, sentido: mes > ultima.mes ? "sai" : "volta" } : null,
  );
  // Quem acabou de sair da frente reaparece direto no fundo do bloco (a cópia dela é que vira).
  const [saiu, setSaiu] = useState<ChaveFolha | null>(null);

  const n = folhas.length;
  const iAtiva = Math.max(
    0,
    folhas.findIndex((f) => f.chave === ativa),
  );
  const frente = folhas[iAtiva];
  useEffect(() => {
    ultima = { mes, nomeMes, folha: frente };
  }, [mes, nomeMes, frente]);

  function trazer(chave: ChaveFolha) {
    if (chave === frente.chave) return;
    setPrimeira(false); // senão a chegada recomeça quando a folha volta ao bloco
    if (!movimentoReduzido()) {
      setVirada({ folha: frente, mes: nomeMes, sentido: "sai" });
      setSaiu(frente.chave);
    }
    setAtiva(chave);
  }
  const terminou = () => {
    setVirada(null);
    setSaiu(null);
  };

  return (
    <section ref={area} className="bloco" aria-label={`Resumo de ${nomeMes}`} data-primeira={primeira || undefined}>
      <div ref={objeto} className="bloco-corpo">
        <i className="bloco-sombra" aria-hidden />
        {folhas.map((f, i) => {
          const pos = (i - iAtiva + n) % n;
          return (
            <div
              key={f.chave}
              className="bloco-folha"
              data-folha={f.chave}
              data-pos={pos}
              data-saiu={saiu === f.chave || undefined}
              data-chega={pos === 0 && virada?.sentido === "volta" ? "" : undefined}
              onAnimationEnd={(e) => e.animationName === "folha-volta" && terminou()}
              style={{ "--pos": pos } as React.CSSProperties}
            >
              <button type="button" className="bloco-aba" aria-pressed={pos === 0} onClick={() => trazer(f.chave)}>
                <span>{f.rotulo}</span>
                <span className="valor">{formatarBRL(f.centavos)}</span>
              </button>
              {pos === 0 && (
                <Frente folha={f} dias={dias} nomeMes={nomeMes}>
                  {f.chave === "saldo" ? children : null}
                </Frente>
              )}
            </div>
          );
        })}
        {virada && (
          <div
            key={`${virada.mes}-${virada.folha.chave}`}
            className="bloco-folha bloco-virada"
            data-folha={virada.folha.chave}
            data-sentido={virada.sentido}
            data-pos={0}
            style={{ "--pos": 0 } as React.CSSProperties}
            onAnimationEnd={(e) => e.animationName === "folha-sai" && terminou()}
            aria-hidden
          >
            <div className="bloco-aba">
              <span>{virada.folha.rotulo}</span>
            </div>
            <div className="bloco-frente">
              <p>
                {virada.folha.rotulo} de {virada.mes}
              </p>
              <p className="bloco-numero valor" style={{ "--letras": formatarBRL(virada.folha.centavos).length } as React.CSSProperties}>
                {formatarBRL(virada.folha.centavos)}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** A folha da frente: número grande e o caminho dia a dia. Arrastar na linha mostra o valor daquele dia. */
function Frente({ folha, dias, nomeMes, children }: { folha: FolhaDoBloco; dias: number; nomeMes: string; children?: ReactNode }) {
  const [dia, setDia] = useState<number | null>(null);
  const linha = useRef<HTMLDivElement>(null);
  const { serie, centavos, rotulo } = folha;
  const temLinha = serie.length >= 2 && serie.some((v) => v !== 0);
  const min = Math.min(0, ...serie);
  const max = Math.max(0, ...serie);
  const x = (i: number) => (dias > 1 ? (i / (dias - 1)) * L : 0);
  const y = (v: number) => 5 + (1 - (v - min) / (max - min || 1)) * (A - 10);
  const caminho = `M${serie.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" L")}`;
  const ultimo = serie.length - 1;
  const ativo = dia === null ? ultimo : Math.min(dia, ultimo);
  const valor = dia === null ? centavos : serie[ativo];

  // offsetX já vem no plano da folha, mesmo com ela inclinada.
  function mover(e: React.PointerEvent) {
    const largura = linha.current?.offsetWidth;
    if (!largura) return;
    setDia(Math.max(0, Math.min(ultimo, Math.round((e.nativeEvent.offsetX / largura) * (dias - 1)))));
  }

  return (
    <div className="bloco-frente">
      <h2>{dia === null ? `${rotulo} de ${nomeMes}` : `${rotulo} até ${dia + 1} de ${nomeMes}`}</h2>
      <p className="bloco-numero" style={{ "--letras": formatarBRL(valor).length, "--rolar": dia === null ? undefined : "180ms" } as React.CSSProperties}>
        <Numero centavos={valor} className="valor" />
      </p>
      <div className="bloco-nota">{children}</div>
      {temLinha && (
        <div
          className="bloco-linha"
          role="img"
          aria-label={`${rotulo} dia a dia: ${formatarBRL(serie[0])} no dia 1 e ${formatarBRL(serie[ultimo])} no dia ${serie.length}.`}
        >
          <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" aria-hidden>
            <line x1="0" x2={L} y1={y(0)} y2={y(0)} className="bloco-zero" />
            {serie.length < dias && <line x1={x(ultimo)} x2={L} y1={y(serie[ultimo])} y2={y(serie[ultimo])} className="bloco-resto" />}
            <path d={caminho} />
          </svg>
          {dia !== null && <i className="bloco-dia" style={{ left: `${(x(ativo) / L) * 100}%` }} />}
          <i className="bloco-ponto" style={{ left: `${(x(ativo) / L) * 100}%`, top: `${(y(serie[ativo]) / A) * 100}%` }} />
          <div
            ref={linha}
            className="bloco-toque"
            onPointerMove={mover}
            onPointerDown={mover}
            onPointerLeave={() => setDia(null)}
            onPointerUp={(e) => e.pointerType !== "mouse" && setDia(null)}
            onPointerCancel={() => setDia(null)}
          />
        </div>
      )}
    </div>
  );
}
