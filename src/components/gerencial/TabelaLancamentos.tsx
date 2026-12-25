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
              className="linha-toque grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-3 text-left md:grid-cols-[5.5rem_minmax(0,1fr)_auto_8.5rem] md:py-2.5"
              onClick={() => abrirEdicao(t)}
            >
              <span className="valor text-texto-2 text-[12.5px] max-md:hidden">{formatarData(dataReferencia(t))}</span>
              <span className="min-w-0 max-md:contents">
                <span className="block truncate text-[15px] font-medium max-md:col-start-1 max-md:row-start-1 md:text-[14px]">{t.descricao}</span>
                <span className="text-texto-3 block truncate text-[13px] max-md:col-start-1 max-md:row-start-2 md:text-[12.5px]">
                  <span className="valor md:hidden">{formatarData(dataReferencia(t))} · </span>
                  {[tipo, t.pessoa, t.categoria, t.centroCusto, t.contaNome].filter(Boolean).join(" · ")}
                </span>
              </span>
              {/* No celular, só o que foge do comum: quase tudo aqui já foi pago. */}
              <span className={`justify-self-end max-md:col-start-2 max-md:row-start-2 ${situacaoDe(t, hoje) === "paga" ? "max-md:hidden" : ""}`}>
                <SeloSituacao situacao={situacaoDe(t, hoje)} tipo={t.tipo} />
              </span>
              <span className="valor text-right text-[15px] font-medium max-md:col-start-2 max-md:row-start-1 md:text-[14px]">{formatarBRL(valor)}</span>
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
