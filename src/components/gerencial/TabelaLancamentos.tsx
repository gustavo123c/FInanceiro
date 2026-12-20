"use client";

import { useState } from "react";
import { useApp } from "@/components/app/contexto";
import { SeloSituacao } from "@/components/vencimentos/ListaContas";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { dataReferencia, situacaoDe } from "@/lib/financas/gerencial";
import type { TransacaoVista } from "@/lib/tipos-app";

const PAGINA = 100;

/** Lançamentos do relatório. Na impressão saem só os que estão na tela; a planilha traz todos. */
export function TabelaLancamentos({ itens, hoje }: { itens: { t: TransacaoVista; tipo: string; valor: number }[]; hoje: string }) {
  const { abrirEdicao } = useApp();
  const [limite, setLimite] = useState(PAGINA);
  return (
    <>
      <ul className="divide-borda divide-y">
        {itens.slice(0, limite).map(({ t, tipo, valor }) => (
          <li key={t.id}>
            <button
              type="button"
              className="hover:bg-superficie-2 flex w-full flex-wrap items-center gap-x-3 px-4 py-2.5 text-left md:px-5"
              onClick={() => abrirEdicao(t)}
            >
              <span className="valor text-texto-2 w-20 shrink-0 text-[12.5px]">{formatarData(dataReferencia(t))}</span>
              <span className="min-w-0 flex-1 basis-40">
                <span className="block truncate text-[14px] font-medium">{t.descricao}</span>
                <span className="text-texto-3 block truncate text-[12.5px]">
                  {[tipo, t.pessoa, t.categoria, t.centroCusto, t.contaNome].filter(Boolean).join(" · ")}
                </span>
              </span>
              <SeloSituacao situacao={situacaoDe(t, hoje)} tipo={t.tipo} />
              <span className="valor ml-auto text-[14px] font-medium">{formatarBRL(valor)}</span>
            </button>
          </li>
        ))}
      </ul>
      {itens.length > limite && (
        <button type="button" className="text-marca border-borda min-h-11 w-full border-t text-[13px] font-medium" onClick={() => setLimite((n) => n + PAGINA)}>
          Mostrar mais ({itens.length - limite})
        </button>
      )}
    </>
  );
}
