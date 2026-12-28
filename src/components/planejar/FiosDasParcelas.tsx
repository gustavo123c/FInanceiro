"use client";

import { useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { ALTURA_DOS_FIOS, type Fio, type FiosDoCartao } from "@/lib/financas/fios";

/** Tons da mesma terra, bem separados no claro e no escuro. O nome de cada fio está no botão embaixo. */
const CORES = [
  "color-mix(in oklab, var(--marca) 58%, var(--fundo))",
  "color-mix(in oklab, var(--tinta) 62%, var(--fundo))",
  "color-mix(in oklab, var(--marca) 45%, var(--tinta))",
  "color-mix(in oklab, var(--tinta) 34%, var(--fundo))",
  "var(--tinta)",
];

/** Cada compra parcelada é um fio que segue pelos meses e acaba quando termina de pagar. */
export function FiosDasParcelas({ dados, nomes, comprometido }: { dados: FiosDoCartao; nomes: string[]; comprometido: number }) {
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const { meses, fios, depois, largura } = dados;
  const ativo = fios.find((f) => f.chave === escolhida);
  const parceladas = fios.filter((f) => f.chave !== "avista" && f.chave !== "outras");
  const cor = (f: Fio) => (f.chave === "avista" ? "var(--marca)" : f.chave === "outras" ? "var(--serie-gasto)" : CORES[parceladas.indexOf(f) % CORES.length]);
  const tocar = (c: string) => setEscolhida((antes) => (antes === c ? null : c));
  const colunas = { gridTemplateColumns: `repeat(${meses.length}, minmax(0, 1fr))` };
  const valor = ativo ? ativo.valores.reduce((s, v) => s + v, 0) : comprometido;

  return (
    <div className="mt-2">
      <div aria-live="polite">
        <p className="text-texto-2 text-[14px]">
          {!ativo
            ? "Em compras que ainda vão cair"
            : ativo.de === ativo.ate
              ? `${ativo.nome}, em ${nomes[ativo.de].toLowerCase()}`
              : `${ativo.nome}, até ${nomes[ativo.ate].toLowerCase()}${depois > 0 && ativo.ate === meses.length - 1 ? " ou depois" : ""}`}
        </p>
        <p className="valor text-[30px] leading-tight font-semibold tracking-tight">{formatarBRL(valor)}</p>
      </div>

      <svg
        viewBox={`0 0 ${largura} ${ALTURA_DOS_FIOS}`}
        preserveAspectRatio="none"
        className="mt-4 block w-full overflow-visible"
        style={{ height: ALTURA_DOS_FIOS }}
        aria-hidden
      >
        {fios.map((f) => (
          <path key={f.chave} className="fio" d={f.desenho} fill={cor(f)} opacity={!ativo || ativo === f ? 1 : 0.22} onClick={() => tocar(f.chave)} />
        ))}
      </svg>
      <ol className="mt-2 grid text-center" style={colunas}>
        {meses.map((m, i) => (
          <li key={m.fecha} className="min-w-0">
            <span className="block text-[13px] font-medium" aria-hidden>
              {nomes[i].slice(0, 3).toLowerCase()}
            </span>
            <span className="sr-only">{nomes[i]}: </span>
            <span className={`valor text-texto-2 block tracking-tight ${meses.length > 4 ? "text-[11px] md:text-[13px]" : "text-[13px]"}`}>
              {formatarBRL(ativo ? ativo.valores[i] : m.total).replace(/^R\$\s*/, "")}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap gap-2">
        {fios.map((f) => (
          <button
            key={f.chave}
            type="button"
            aria-pressed={ativo === f}
            onClick={() => tocar(f.chave)}
            className={`flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 text-[14px] font-medium ${ativo === f ? "bg-(--tinta) text-(--tinta-texto)" : "bg-superficie-2"}`}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: cor(f) }} aria-hidden />
            <span className="truncate">{f.nome}</span>
          </button>
        ))}
      </div>
      {depois > 0 && (
        <p className="text-texto-2 mt-3 text-[14px]">
          Depois de {nomes.at(-1)!.toLowerCase()}, ainda há <span className="valor">{formatarBRL(depois)}</span>.
        </p>
      )}
    </div>
  );
}
