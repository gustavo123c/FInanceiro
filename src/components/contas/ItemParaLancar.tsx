"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { dataCurta } from "@/lib/financas/datas";
import type { TipoMovimento } from "@/lib/financas/tipos";
import type { Categoria, ItemExtrato } from "@/lib/tipos-app";
import { ValorLiquido } from "@/components/ui/Valor";

export interface Edicao {
  marcado: boolean;
  tipo: TipoMovimento;
  descricao: string;
  categoriaId: string | null;
  outraContaId: string | null;
}

const NOME_DO_TIPO: Record<TipoMovimento, string> = { entrada: "Entrada", saida: "Gasto", investimento: "Investimento", transferencia: "Transferência" };

/**
 * Um item do extrato que ainda não está no site, com o que a pessoa pode ajustar antes de lançar.
 * No celular é uma linha só, e tocar nela abre os campos: com dezenas de itens, três campos em cada um não deixam ver a lista.
 */
export function ItemParaLancar({
  item: i,
  edicao: e,
  categorias,
  outrasContas: outras,
  ocupado,
  onMudar,
  onIgnorar,
}: {
  item: ItemExtrato;
  edicao: Edicao;
  categorias: Pick<Categoria, "id" | "nome">[];
  outrasContas: { id: string; nome: string }[];
  ocupado: boolean;
  onMudar: (p: Partial<Edicao>) => void;
  onIgnorar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const categoria = categorias.find((c) => c.id === e.categoriaId)?.nome;
  return (
    <li className={`flex gap-3 py-3 ${e.marcado ? "" : "opacity-60"}`}>
      <input
        type="checkbox"
        aria-label={`Lançar ${i.descricao}`}
        className="mt-2.5 size-5 shrink-0 accent-[var(--marca)]"
        checked={e.marcado}
        onChange={(ev) => onMudar({ marcado: ev.target.checked })}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <button
          type="button"
          className="-my-3 flex w-full items-center gap-3 py-3 text-left sm:hidden"
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="min-w-0 truncate font-medium">{e.descricao || "Sem descrição"}</span>
              <ValorLiquido centavos={i.valorCentavos} className="shrink-0 font-medium" />
            </span>
            <span className="text-texto-2 mt-0.5 block truncate text-[12.5px]">
              {dataCurta(i.data)} · {e.tipo === "saida" ? (categoria ?? <span className="text-alerta">Sem categoria</span>) : NOME_DO_TIPO[e.tipo]}
            </span>
          </span>
          <ChevronDown className={`text-texto-3 size-4 shrink-0 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <p className="flex items-baseline justify-between gap-3 max-sm:hidden">
          <span className="text-texto-2 text-[12.5px]">{dataCurta(i.data)}</span>
          <ValorLiquido centavos={i.valorCentavos} className="text-[14px] font-medium" />
        </p>
        <div className={`grid gap-2 ${aberto ? "max-sm:pt-3" : "max-sm:hidden"} sm:grid-cols-[minmax(0,1fr)_9rem_11rem_auto]`}>
          <input
            aria-label="Descrição"
            className="campo py-2 text-sm"
            value={e.descricao}
            maxLength={120}
            onChange={(ev) => onMudar({ descricao: ev.target.value })}
          />
          <select aria-label="Tipo" className="campo py-2 text-sm" value={e.tipo} onChange={(ev) => onMudar({ tipo: ev.target.value as TipoMovimento })}>
            {i.valorCentavos > 0 ? (
              <option value="entrada">Entrada</option>
            ) : (
              <>
                <option value="saida">Gasto</option>
                <option value="investimento">Investimento</option>
              </>
            )}
            <option value="transferencia">Transferência</option>
          </select>
          {e.tipo === "saida" ? (
            <select
              aria-label="Categoria"
              className="campo py-2 text-sm"
              value={e.categoriaId ?? ""}
              onChange={(ev) => onMudar({ categoriaId: ev.target.value || null })}
            >
              <option value="">Sem categoria</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          ) : e.tipo === "transferencia" ? (
            <select
              aria-label={i.valorCentavos > 0 ? "De qual conta" : "Para qual conta"}
              className="campo py-2 text-sm"
              value={e.outraContaId ?? ""}
              onChange={(ev) => onMudar({ outraContaId: ev.target.value || null })}
            >
              <option value="">{i.valorCentavos > 0 ? "De outro banco" : "Para outro banco"}</option>
              {outras.map((c) => (
                <option key={c.id} value={c.id}>
                  {i.valorCentavos > 0 ? "De" : "Para"} {c.nome}
                </option>
              ))}
            </select>
          ) : (
            <span className="hidden sm:block" />
          )}
          <button type="button" className="btn btn-fantasma btn-sm" disabled={ocupado} onClick={onIgnorar}>
            Ignorar
          </button>
        </div>
      </div>
    </li>
  );
}
