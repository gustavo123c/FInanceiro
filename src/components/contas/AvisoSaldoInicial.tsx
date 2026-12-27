"use client";

import { AlertTriangle } from "lucide-react";
import { salvarSaldoInicial } from "@/app/acoes-contas";
import type { DadosConciliacao } from "@/lib/dados";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { useApp } from "@/components/app/contexto";
import type { Rodar } from "./rodar";

/** Sem o saldo inicial, o saldo da conta considera só o que foi lançado. */
export function AvisoSaldoInicial({
  contaId,
  sugerido,
  ocupado,
  rodar,
  onInformar,
}: {
  contaId: string;
  sugerido: DadosConciliacao["saldoSugerido"];
  ocupado: boolean;
  rodar: Rodar;
  onInformar: () => void;
}) {
  const { toast } = useApp();
  return (
    <div role="note" className="border-borda-forte flex flex-wrap items-center gap-3 border-y py-4 text-[13.5px]">
      <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-60">
        {sugerido ? (
          <>
            Pelo extrato, a conta começou {formatarData(sugerido.data)} com <b className="valor">{formatarBRL(sugerido.centavos)}</b>. Use esse valor para o
            site partir do mesmo ponto que o banco.
          </>
        ) : (
          "Diga quanto a conta tinha num dia, e o site soma a partir dali. Sem isso, o saldo considera só o que você lançou."
        )}
      </p>
      {sugerido ? (
        <button
          type="button"
          className="btn btn-primario btn-sm"
          disabled={ocupado}
          onClick={() =>
            rodar(
              () => salvarSaldoInicial(contaId, sugerido.centavos, sugerido.data),
              () => toast({ mensagem: "Saldo inicial salvo" }),
            )
          }
        >
          Usar esse valor
        </button>
      ) : (
        <button type="button" className="btn btn-secundario btn-sm" onClick={onInformar}>
          Informar saldo
        </button>
      )}
    </div>
  );
}
