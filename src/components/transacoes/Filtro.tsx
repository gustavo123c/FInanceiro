"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import type { Grupo } from "@/lib/financas/lista";

function useMenu() {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAberto(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", f);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", f);
      document.removeEventListener("keydown", k);
    };
  }, [aberto]);
  return { aberto, setAberto, ref };
}

/** Um filtro da lista: serve ao chip com menu do computador e à janela do celular. */
export interface GrupoDeFiltro {
  id: Grupo;
  rotulo: string;
  opcoes: { valor: string; rotulo: string; cor?: string }[];
  marcados: ReadonlySet<string>;
  onMudar: (m: ReadonlySet<string>) => void;
}

/** Chip de filtro com várias opções marcáveis. */
export function FiltroOpcoes({ rotulo, opcoes, marcados, onMudar }: Omit<GrupoDeFiltro, "id">) {
  const { aberto, setAberto, ref } = useMenu();
  const ativos = opcoes.filter((o) => marcados.has(o.valor));
  const texto = ativos.length === 0 ? rotulo : ativos.length === 1 ? `${rotulo}: ${ativos[0].rotulo}` : `${rotulo} (${ativos.length})`;
  return (
    // No celular os chips ficam num trilho que rola de lado; sem "relative" aqui, o menu se ancora na barra de filtros e não é cortado.
    <div ref={ref} className="md:relative">
      <button type="button" className="chip" data-ativo={ativos.length > 0} aria-expanded={aberto} aria-haspopup="listbox" onClick={() => setAberto(!aberto)}>
        <span className="max-w-44 truncate">{texto}</span>
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {aberto && (
        <div role="listbox" aria-multiselectable className="menu top-full left-0 mt-1 max-h-80 overflow-y-auto max-md:inset-x-4 md:top-10 md:mt-0">
          {opcoes.length === 0 && <p className="text-texto-3 px-2.5 py-2 text-[13px]">Nada para filtrar neste mês.</p>}
          {opcoes.map((o) => {
            const sel = marcados.has(o.valor);
            return (
              <button
                key={o.valor}
                type="button"
                role="option"
                aria-selected={sel}
                className="menu-item"
                onClick={() => {
                  const n = new Set(marcados);
                  if (sel) n.delete(o.valor);
                  else n.add(o.valor);
                  onMudar(n);
                }}
              >
                <span className={`grid size-4 place-items-center rounded border ${sel ? "border-marca bg-marca text-marca-texto" : "border-borda-forte"}`}>
                  {sel && <Check className="size-3" strokeWidth={3} />}
                </span>
                {o.cor && <span className="size-2 rounded-full" style={{ background: o.cor }} aria-hidden />}
                <span className="flex-1 truncate">{o.rotulo}</span>
              </button>
            );
          })}
          {ativos.length > 0 && (
            <>
              <div className="bg-borda my-1 h-px" />
              <button type="button" className="menu-item text-texto-2" onClick={() => onMudar(new Set())}>
                <X className="size-4" /> Limpar
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export const reais = (c: number | null) => (c === null ? "" : String(c / 100).replace(".", ","));
export const lerReais = (s: string) => {
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return s.trim() && Number.isFinite(n) ? Math.round(n * 100) : null;
};

export const textoDoValor = (min: number | null, max: number | null) =>
  min !== null && max !== null ? `R$ ${reais(min)} a ${reais(max)}` : min !== null ? `Acima de R$ ${reais(min)}` : `Até R$ ${reais(max)}`;

export function FiltroValor({ min, max, onMudar }: { min: number | null; max: number | null; onMudar: (min: number | null, max: number | null) => void }) {
  const { aberto, setAberto, ref } = useMenu();
  const [a, setA] = useState(reais(min));
  const [b, setB] = useState(reais(max));
  const ativo = min !== null || max !== null;
  const texto = ativo ? textoDoValor(min, max) : "Valor";
  return (
    <div ref={ref} className="md:relative">
      <button type="button" className="chip" data-ativo={ativo} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <span className="tabular">{texto}</span>
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {aberto && (
        <form
          className="menu top-full left-0 mt-1 w-64 space-y-3 p-3 max-md:inset-x-4 max-md:w-auto md:top-10 md:mt-0"
          onSubmit={(e) => {
            e.preventDefault();
            onMudar(lerReais(a), lerReais(b));
            setAberto(false);
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="text-texto-2 text-[12px]">
              De (R$)
              <input autoFocus inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} className="campo mt-1 h-9" placeholder="0" />
            </label>
            <label className="text-texto-2 text-[12px]">
              Até (R$)
              <input inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} className="campo mt-1 h-9" placeholder="sem limite" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-fantasma btn-sm"
              onClick={() => {
                setA("");
                setB("");
                onMudar(null, null);
                setAberto(false);
              }}
            >
              Limpar
            </button>
            <button type="submit" className="btn btn-primario btn-sm">
              Aplicar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
