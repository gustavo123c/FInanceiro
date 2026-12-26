"use client";

import { Check, Link2, X } from "lucide-react";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import { STATUS } from "@/lib/atividade";
import type { sugerirPares } from "@/lib/financas/conciliacao";
import { formatarData } from "@/lib/financas/datas";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import type { CandidatoVisto } from "@/lib/dados";
import type { ItemExtrato } from "@/lib/tipos-app";

export type Par = ReturnType<typeof sugerirPares>[number];

/** Sugestão de correspondência: o item do extrato, o lançamento parecido e a decisão da pessoa. */
export function LinhaPar({
  par: p,
  item: i,
  lancamento: t,
  ocupado,
  onConfirmar,
  onRecusar,
}: {
  par: Par;
  item: ItemExtrato;
  lancamento: CandidatoVisto;
  ocupado: boolean;
  onConfirmar: () => void;
  onRecusar: () => void;
}) {
  const { podeEditar, abrirEdicao } = useApp();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex items-baseline justify-between gap-3 text-[14px]">
          <span className="min-w-0 truncate" title={i.descricao}>
            {descricaoLimpa(i.descricao)}
          </span>
          <ValorLiquido centavos={i.valorCentavos} className="shrink-0 font-medium" />
        </p>
        <p className="text-texto-2 mt-0.5 flex items-center gap-1.5 text-[12.5px]">
          <span className="shrink-0">{formatarData(i.data)}</span>
          <Link2 className="text-texto-3 size-3.5 shrink-0" aria-hidden />
          <button
            type="button"
            className="-my-3 min-w-0 truncate py-3 text-left underline decoration-dotted underline-offset-2 md:my-0 md:py-0"
            onClick={() => abrirEdicao(t)}
          >
            {t.descricao}
            {t.data ? ` · ${formatarData(t.data)}` : " · sem data"}
          </button>
        </p>
        {(!p.certeza || t.status !== "pago") && (
          <p className="text-alerta mt-0.5 text-[12px]">
            {t.status !== "pago"
              ? `Está como ${STATUS[t.status].rotulo.toLowerCase()}: ao confirmar, vira paga em ${formatarData(i.data)}.`
              : p.dias === null
                ? `Está sem data: ao confirmar, recebe ${formatarData(i.data)}.`
                : p.dias > 3
                  ? `${p.dias} ${p.dias === 1 ? "dia" : "dias"} de diferença. Confira antes.`
                  : t.disputada
                    ? `${t.contaNome} também tem um gasto desse valor no extrato. Confira de qual dos dois é.`
                    : "Há outro lançamento com esse valor. Confira antes."}
          </p>
        )}
        {t.anotadaFora && <p className="text-texto-2 mt-0.5 text-[12px]">Está em {t.contaNome}. Ao confirmar, passa para este cartão.</p>}
      </div>
      {podeEditar && (
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" className="btn btn-secundario btn-sm max-sm:flex-1" disabled={ocupado} onClick={onConfirmar}>
            <Check className="size-4" aria-hidden /> É este
          </button>
          <button type="button" className="btn btn-fantasma btn-sm max-sm:flex-1" disabled={ocupado} onClick={onRecusar}>
            <X className="size-4" aria-hidden /> Não é
          </button>
        </div>
      )}
    </li>
  );
}
