"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Table2, LineChart } from "lucide-react";

/** Largura real do contêiner (o SVG é desenhado em pixels, sem distorcer texto). */
export function useLargura<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => Math.round(el.getBoundingClientRect().width);
    setLargura(medir());
    // Enquanto o conteúdo chega por streaming ele pode estar oculto (largura 0): mede de novo a cada quadro.
    let raf = 0;
    let tentativas = 0;
    const repetir = () => {
      const w = medir();
      if (w > 0) setLargura(w);
      else if (tentativas++ < 240) raf = requestAnimationFrame(repetir);
    };
    raf = requestAnimationFrame(repetir);
    const ro = new ResizeObserver(([e]) => setLargura(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);
  // Antes de medir (HTML do servidor), desenha numa largura padrão e o SVG escala até 100%.
  return [ref, largura || 480, largura > 0] as const;
}

/** Escala "bonita" para o eixo Y: começa em zero e termina num número redondo. */
export function escalaY(max: number, marcas = 3): number[] {
  if (max < 100) return [0, 100_00]; // menos de R$ 1 daria marcas repetidas ("R$ 0, R$ 0")
  const bruto = max / marcas;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot;
  return Array.from({ length: Math.ceil(max / passo) + 1 }, (_, i) => i * passo);
}

export function Legenda({ itens }: { itens: { rotulo: string; cor: string; tracejado?: boolean; linha?: boolean }[] }) {
  return (
    <ul className="text-texto-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
      {itens.map((i) => (
        <li key={i.rotulo} className="flex items-center gap-1.5">
          {i.linha || i.tracejado ? (
            <svg width="16" height="8" aria-hidden>
              <line x1="0" x2="16" y1="4" y2="4" stroke={i.cor} strokeWidth="2" strokeDasharray={i.tracejado ? "3 3" : undefined} />
            </svg>
          ) : (
            <span className="size-2.5 rounded-[3px]" style={{ background: i.cor }} aria-hidden />
          )}
          {i.rotulo}
        </li>
      ))}
    </ul>
  );
}

/** Caixa de dica que segue o ponteiro, sem sair do gráfico. */
export function Dica({ x, y, largura, children }: { x: number; y: number; largura: number; children: React.ReactNode }) {
  const esquerda = x > largura / 2;
  return (
    <div
      role="status"
      className="dica-grafico pointer-events-none absolute z-10 rounded-xl px-3 py-2 text-[12px] whitespace-nowrap shadow-[var(--sombra-flutuante)]"
      style={{ top: Math.max(0, y - 8), left: esquerda ? undefined : x + 12, right: esquerda ? largura - x + 12 : undefined }}
    >
      {children}
    </div>
  );
}

/** Alterna entre gráfico e tabela (acessibilidade e leitura exata dos números). */
export function GraficoOuTabela({
  titulo,
  grafico,
  tabela,
  acoes,
}: {
  titulo: React.ReactNode;
  grafico: React.ReactNode;
  tabela: React.ReactNode;
  acoes?: React.ReactNode;
}) {
  const [verTabela, setVerTabela] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <div className="min-w-0">{titulo}</div>
        <div className="flex shrink-0 items-center gap-1">
          {acoes}
          <button
            type="button"
            onClick={() => setVerTabela(!verTabela)}
            className="btn btn-fantasma btn-sm"
            aria-pressed={verTabela}
            aria-label={verTabela ? "Ver como gráfico" : "Ver como tabela"}
            data-dica={verTabela ? "Ver gráfico" : "Ver tabela"}
          >
            {verTabela ? <LineChart className="size-4" /> : <Table2 className="size-4" />}
          </button>
        </div>
      </div>
      {verTabela ? <div className="max-h-80 overflow-auto">{tabela}</div> : grafico}
    </div>
  );
}

export function Tabela({ colunas, linhas }: { colunas: string[]; linhas: (string | number)[][] }) {
  return (
    <table className="w-full text-[13px]">
      <thead className="bg-superficie text-texto-3 sticky top-0 text-left">
        <tr>
          {colunas.map((c, i) => (
            <th key={c} className={`py-2 font-medium ${i > 0 ? "text-right" : ""}`}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i} className="border-borda border-t">
            {l.map((v, j) => (
              <td key={j} className={`py-1.5 ${j > 0 ? "valor text-right" : ""}`}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
