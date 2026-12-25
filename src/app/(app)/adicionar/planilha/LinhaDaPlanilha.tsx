"use client";

import { memo, useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL, parseValorBR } from "@/lib/financas/dinheiro";
import { TEXTO_AVISO, type ItemImportado } from "@/lib/financas/planilha";
import { FORMAS_PAGAMENTO, type TipoMovimento } from "@/lib/financas/tipos";

export interface Linha extends ItemImportado {
  chave: number;
  marcado: boolean;
  valorTexto: string;
}

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "− Saída" },
  { valor: "entrada", rotulo: "+ Entrada" },
  { valor: "investimento", rotulo: "Investimento" },
  { valor: "transferencia", rotulo: "Transferência" },
];

const NOME_TIPO: Record<TipoMovimento, string> = { entrada: "Entrada", saida: "Gasto", investimento: "Investimento", transferencia: "Transferência" };

const COR_TIPO: Record<TipoMovimento, string> = {
  entrada: "text-entrada",
  saida: "text-texto",
  investimento: "text-invest",
  transferencia: "text-texto-2",
};

/** Uma linha para conferir. No celular é um resumo que abre os campos ao tocar; o que falta preencher já vem aberto. */
export const LinhaDaPlanilha = memo(function LinhaDaPlanilha({
  linha: l,
  hoje,
  categorias,
  onMudar,
}: {
  linha: Linha;
  hoje: string;
  categorias: string[];
  onMudar: (chave: number, parcial: Partial<Linha>) => void;
}) {
  const [aberta, setAberta] = useState(!l.data || !l.valorTexto || !l.descricao);
  const valor = parseValorBR(l.valorTexto);
  const extras = [l.tipo !== "transferencia" && l.formaPagamento ? FORMAS_PAGAMENTO[l.formaPagamento] : null, l.observacao].filter(Boolean).join(" · ");
  return (
    <li
      className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 py-3 lg:grid-cols-[auto_9rem_1fr_8rem_9rem_12rem_10rem] lg:items-center ${l.marcado ? "" : "opacity-60"}`}
    >
      <input
        type="checkbox"
        aria-label={`Importar ${l.descricao}`}
        className="mt-2 size-5 accent-[var(--marca)] lg:mt-0"
        checked={l.marcado}
        onChange={(e) => onMudar(l.chave, { marcado: e.target.checked })}
      />
      <button type="button" className="col-start-2 min-w-0 text-left lg:hidden" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
        <span className="flex items-baseline justify-between gap-3 text-[14px]">
          <span className="truncate font-medium">{l.descricao || "Sem descrição"}</span>
          <span className={`shrink-0 font-semibold tabular-nums ${COR_TIPO[l.tipo]}`}>
            {l.tipo === "entrada" ? "+ " : l.tipo === "saida" ? "− " : ""}
            {valor ? formatarBRL(valor) : l.valorTexto || "?"}
          </span>
        </span>
        <span className="text-texto-3 mt-0.5 flex items-center justify-between gap-3 text-[12.5px]">
          <span className="truncate">
            {[l.data ? formatarData(l.data) : "Sem data", l.tipo === "saida" ? (l.categoria ?? "Sem categoria") : NOME_TIPO[l.tipo], l.pessoa]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <ChevronDown className={`size-4 shrink-0 transition-transform duration-150 ${aberta ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      <div className={`col-start-2 grid-cols-2 gap-2 lg:contents ${aberta ? "grid" : "hidden"}`}>
        <input
          type="date"
          aria-label="Data"
          className="campo py-2 text-sm"
          value={l.data ?? ""}
          max={hoje}
          onChange={(e) => onMudar(l.chave, { data: e.target.value || null, avisos: l.avisos.filter((a) => a !== "data_nao_encontrada" || !e.target.value) })}
        />
        <input
          aria-label="Descrição"
          className="campo col-span-2 row-start-1 py-2 text-sm lg:col-span-1 lg:row-start-auto"
          value={l.descricao}
          onChange={(e) => onMudar(l.chave, { descricao: e.target.value })}
        />
        <input
          aria-label="Valor"
          inputMode="decimal"
          className={`campo py-2 text-right text-sm font-semibold ${COR_TIPO[l.tipo]}`}
          value={l.valorTexto}
          placeholder="0,00"
          onChange={(e) => {
            const ok = (parseValorBR(e.target.value) ?? 0) > 0;
            onMudar(l.chave, {
              valorTexto: e.target.value,
              avisos: ok ? l.avisos.filter((a) => a !== "valor_ilegivel") : l.avisos,
              ...(ok && l.avisos.includes("valor_ilegivel") ? { marcado: true } : {}),
            });
          }}
        />
        <select aria-label="Tipo" className="campo py-2 text-sm" value={l.tipo} onChange={(e) => onMudar(l.chave, { tipo: e.target.value as TipoMovimento })}>
          {TIPOS.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
        {l.tipo === "saida" ? (
          <select
            aria-label="Categoria"
            className="campo py-2 text-sm"
            value={l.categoria ?? ""}
            onChange={(e) => onMudar(l.chave, { categoria: e.target.value || null, ehPagamentoFatura: e.target.value === "Cartão de crédito" })}
          >
            <option value="">Sem categoria</option>
            {[...new Set([...categorias, ...(l.categoria ? [l.categoria] : [])])].map((c) => (
              <option key={c} value={c}>
                {c}
                {categorias.includes(c) ? "" : " (nova)"}
              </option>
            ))}
          </select>
        ) : (
          <span className="hidden lg:block" />
        )}
        <input
          aria-label="Pessoa"
          className="campo py-2 text-sm"
          placeholder="Pessoa"
          value={l.pessoa ?? ""}
          onChange={(e) => onMudar(l.chave, { pessoa: e.target.value || null })}
        />
      </div>
      {extras && <p className={`text-texto-3 col-start-2 truncate text-[12.5px] lg:col-span-6 lg:block ${aberta ? "" : "hidden"}`}>{extras}</p>}
      {l.avisos.length > 0 && (
        <p className="col-start-2 flex flex-wrap items-center gap-1.5 text-xs lg:col-span-6">
          <AlertTriangle className="text-alerta size-3.5" />
          {l.avisos.map((a) => (
            <span key={a} className="bg-alerta-suave rounded-full px-2 py-0.5 font-medium">
              {TEXTO_AVISO[a]}
            </span>
          ))}
          <span className="text-texto-3">linha {l.linha}</span>
        </p>
      )}
    </li>
  );
});
