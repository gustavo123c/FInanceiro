"use client";

import { useState } from "react";
import Link from "next/link";
import { Folha } from "@/components/ui/Folha";
import { useFilas } from "./AbasFilas";
import { lerReais, reais, type GrupoDeFiltro } from "./Filtro";

const CURTO = 8;

function GrupoDeOpcoes({ g }: { g: GrupoDeFiltro }) {
  const [tudo, setTudo] = useState(false);
  // O que está marcado aparece sempre, mesmo no fim de uma lista longa.
  const vistas = tudo || g.opcoes.length <= CURTO + 1 ? g.opcoes : g.opcoes.filter((o, i) => i < CURTO || g.marcados.has(o.valor));
  return (
    <fieldset>
      <legend className="rotulo">{g.rotulo}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {vistas.map((o) => {
          const marcada = g.marcados.has(o.valor);
          return (
            <button
              key={o.valor}
              type="button"
              className="chip"
              data-ativo={marcada}
              aria-pressed={marcada}
              onClick={() => g.onMudar(new Set(marcada ? [...g.marcados].filter((v) => v !== o.valor) : [...g.marcados, o.valor]))}
            >
              {o.cor && <span className="size-2 rounded-full" style={{ background: o.cor }} aria-hidden />}
              <span className="max-w-56 truncate">{o.rotulo}</span>
            </button>
          );
        })}
        {vistas.length < g.opcoes.length && (
          <button type="button" className="btn btn-fantasma btn-sm text-marca" onClick={() => setTudo(true)}>
            Mais {g.opcoes.length - vistas.length}
          </button>
        )}
      </div>
    </fieldset>
  );
}

function CampoReais({ rotulo, valor, vazio, onMudar }: { rotulo: string; valor: number | null; vazio: string; onMudar: (v: number | null) => void }) {
  const [texto, setTexto] = useState(reais(valor));
  return (
    <label className="text-texto-2 text-[13px]">
      {rotulo}
      <input
        inputMode="decimal"
        value={texto}
        placeholder={vazio}
        className="campo mt-1"
        onChange={(e) => {
          setTexto(e.target.value);
          onMudar(lerReais(e.target.value));
        }}
      />
    </label>
  );
}

/** Todos os filtros numa janela só. A lista atrás já muda a cada toque, e o botão diz quantos sobram. */
export function FolhaFiltros({
  aberta,
  onFechar,
  grupos,
  valor,
  quantos,
  onLimpar,
}: {
  aberta: boolean;
  onFechar: () => void;
  grupos: GrupoDeFiltro[];
  valor: { min: number | null; max: number | null; onMudar: (min: number | null, max: number | null) => void };
  quantos: number;
  onLimpar: (() => void) | null;
}) {
  const [limpezas, setLimpezas] = useState(0);
  const filas = useFilas().filter((f) => f.id);
  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Filtrar"
      rodape={
        <div className="flex gap-2">
          {onLimpar && (
            <button
              type="button"
              className="btn btn-secundario h-11"
              onClick={() => {
                onLimpar();
                setLimpezas((n) => n + 1);
              }}
            >
              Limpar
            </button>
          )}
          <button type="button" className="btn btn-primario h-11 flex-1" onClick={onFechar}>
            {quantos === 0 ? "Nenhum lançamento" : quantos === 1 ? "Ver 1 lançamento" : `Ver ${quantos} lançamentos`}
          </button>
        </div>
      }
    >
      <div className="space-y-6 px-5 pt-1 pb-6">
        {grupos.map((g) => (
          <GrupoDeOpcoes key={g.id} g={g} />
        ))}
        <fieldset key={limpezas}>
          <legend className="rotulo">Valor</legend>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <CampoReais rotulo="De (R$)" vazio="0" valor={valor.min} onMudar={(v) => valor.onMudar(v, valor.max)} />
            <CampoReais rotulo="Até (R$)" vazio="sem limite" valor={valor.max} onMudar={(v) => valor.onMudar(valor.min, v)} />
          </div>
        </fieldset>
        <nav aria-labelledby="titulo-outras-listas">
          <h3 id="titulo-outras-listas" className="rotulo">
            Outras listas
          </h3>
          <ul className="mt-1">
            {filas.map((f) => (
              <li key={f.id}>
                <Link href={f.href} onClick={onFechar} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
                  {f.rotulo}
                  {f.quantos > 0 && <span className="valor text-texto-2">{f.quantos}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </Folha>
  );
}
