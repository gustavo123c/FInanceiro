"use client";

import { useEffect, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { FiltroOpcoes, FiltroValor, textoDoValor, type GrupoDeFiltro } from "./Filtro";
import { FolhaFiltros } from "./FolhaFiltros";

/** Busca e filtros. No computador ficam à vista; no celular, dentro de uma folha, com os que estão em uso embaixo da busca. */
export function BarraDeFiltros({
  q,
  onBusca,
  focar,
  grupos,
  valor,
  emUso,
  quantos,
  onLimpar,
}: {
  q: string;
  onBusca: (q: string) => void;
  focar?: boolean;
  grupos: GrupoDeFiltro[];
  valor: { min: number | null; max: number | null; onMudar: (min: number | null, max: number | null) => void };
  emUso: number;
  quantos: number;
  onLimpar: () => void;
}) {
  const [filtrando, setFiltrando] = useState(false);
  const busca = useRef<HTMLInputElement>(null);
  const { min: vmin, max: vmax, onMudar: mudarValor } = valor;
  const temValor = vmin !== null || vmax !== null;

  useEffect(() => {
    if (focar) busca.current?.focus();
    const f = () => busca.current?.focus();
    window.addEventListener("focar-busca", f);
    return () => window.removeEventListener("focar-busca", f);
  }, [focar]);

  return (
    <>
      <div className="bg-fundo/95 sticky top-16 z-20 -mx-4 space-y-3 px-4 pt-1 pb-2 backdrop-blur-md md:-mx-6 md:px-6 md:pb-3 lg:top-14">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="text-texto-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <input
              ref={busca}
              type="search"
              value={q}
              onChange={(e) => onBusca(e.target.value)}
              placeholder="Nome ou valor"
              aria-label="Buscar por descrição, categoria, pessoa ou valor"
              className="campo h-11 pl-9 md:pr-12"
            />
            <kbd className="absolute top-1/2 right-3 hidden -translate-y-1/2 md:inline-grid">/</kbd>
          </div>
          <button type="button" className="btn btn-secundario h-11 shrink-0 md:hidden" aria-haspopup="dialog" onClick={() => setFiltrando(true)}>
            <SlidersHorizontal className="size-4" aria-hidden /> Filtrar
            {emUso > 0 && (
              <span className="valor bg-marca text-marca-texto grid h-5 min-w-5 place-items-center rounded-full px-1 text-[12px]">
                {emUso}
                <span className="sr-only">{emUso === 1 ? " filtro em uso" : " filtros em uso"}</span>
              </span>
            )}
          </button>
        </div>
        <div className="hidden flex-wrap gap-2 pb-0.5 md:flex">
          {grupos.map((g) => (
            <FiltroOpcoes key={g.id} rotulo={g.rotulo} opcoes={g.opcoes} marcados={g.marcados} onMudar={g.onMudar} />
          ))}
          <FiltroValor key={`${vmin}|${vmax}`} min={vmin} max={vmax} onMudar={mudarValor} />
        </div>
        {emUso > 0 && (
          <ul aria-label="Filtros em uso" className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 md:hidden">
            {grupos.flatMap((g) =>
              [...g.marcados].map((v) => (
                <li key={`${g.id}-${v}`}>
                  <FiltroEmUso
                    texto={g.opcoes.find((o) => o.valor === v)?.rotulo ?? v}
                    onTirar={() => g.onMudar(new Set([...g.marcados].filter((x) => x !== v)))}
                  />
                </li>
              )),
            )}
            {temValor && (
              <li>
                <FiltroEmUso texto={textoDoValor(vmin, vmax)} onTirar={() => mudarValor(null, null)} />
              </li>
            )}
          </ul>
        )}
      </div>
      <FolhaFiltros
        aberta={filtrando}
        onFechar={() => setFiltrando(false)}
        grupos={grupos}
        valor={valor}
        quantos={quantos}
        onLimpar={emUso > 0 ? onLimpar : null}
      />
    </>
  );
}

/** Um filtro em uso, no celular: tocar tira. */
function FiltroEmUso({ texto, onTirar }: { texto: string; onTirar: () => void }) {
  return (
    <button type="button" className="chip whitespace-nowrap" data-ativo aria-label={`Tirar o filtro ${texto}`} onClick={onTirar}>
      <span className="max-w-44 truncate">{texto}</span>
      <X className="size-3.5" aria-hidden />
    </button>
  );
}
