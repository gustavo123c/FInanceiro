"use client";

import { useState, useTransition } from "react";
import { consultarTransacoes } from "@/app/acoes-bancos";
import type { TransacaoDoBanco } from "@/lib/bancos/tipos";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { semQueda } from "@/lib/acao-cliente";
import { AvisoSimulado } from "./AvisoSimulado";

/** Transações como estão no banco, 25 por vez. Só consulta. */
export function Consulta({ conexaoId, contaId, simulado }: { conexaoId: string; contaId: string; simulado: boolean }) {
  const [itens, setItens] = useState<TransacaoDoBanco[] | null>(null);
  const [proximo, setProximo] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<{ de: string; ate: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const buscar = (cursor: string | null) =>
    iniciar(async () => {
      const r = await semQueda(() => consultarTransacoes(conexaoId, contaId, cursor));
      if (!r.ok) return setErro(r.erro);
      setErro(null);
      setItens((l) => [...(cursor ? (l ?? []) : []), ...r.itens]);
      setProximo(r.proximo);
      setPeriodo({ de: r.de, ate: r.ate });
    });

  return (
    <div className="space-y-3 px-5 pb-5 md:px-6">
      {simulado && <AvisoSimulado />}
      {periodo && (
        <p className="text-texto-2 text-[13px]" aria-live="polite">
          {formatarData(periodo.de)} a {formatarData(periodo.ate)} · {itens?.length ?? 0} {proximo ? "carregadas até agora" : "transações"}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-perigo text-[13.5px]">
          {erro}
        </p>
      )}
      {itens?.length === 0 && <p className="text-texto-2 text-[14px]">Nenhuma transação nesse período.</p>}
      {!!itens?.length && (
        <ul className="divide-borda divide-y">
          {itens.map((t) => (
            <li key={t.id} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
              <span className="min-w-0">
                <span className="block truncate">{t.descricao ?? "Sem descrição"}</span>
                <span className="text-texto-3 text-[12px]">{dataCurta(t.data)}</span>
              </span>
              <span className={`valor shrink-0 ${(t.valorCentavos ?? 0) > 0 ? "text-entrada" : ""}`}>{formatarBRL(t.valorCentavos ?? 0, { sinal: true })}</span>
            </li>
          ))}
        </ul>
      )}
      {(itens === null || proximo || erro) && (
        <button type="button" className="btn btn-secundario w-full" disabled={pendente} onClick={() => buscar(itens === null ? null : proximo)}>
          {pendente ? "Buscando…" : erro ? "Tentar de novo" : itens === null ? "Buscar no banco" : "Carregar mais"}
        </button>
      )}
    </div>
  );
}
