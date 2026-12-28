"use client";

import { useState } from "react";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import { efeitoNaConta } from "@/lib/financas/conciliacao";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import type { TransacaoVista } from "@/lib/tipos-app";
import { Bloco, PAGINA, VerMais } from "./PecasConciliacao";

/** O que está lançado nesta conta e o extrato não mostra. */
export function BlocoSobram({ sobram, contaId, de, ate }: { sobram: TransacaoVista[]; contaId: string; de: string; ate: string }) {
  const { abrirEdicao } = useApp();
  const [limite, setLimite] = useState(PAGINA);
  return (
    <Bloco
      titulo="Só está no site"
      quantos={sobram.length}
      descricao={`Lançado nesta conta entre ${formatarData(de)} e ${formatarData(ate)}, mas o banco não mostra. Pode ser de outra conta, repetido ou com valor errado.`}
    >
      <ul className="divide-borda divide-y">
        {sobram.slice(0, limite).map((t) => (
          <li key={t.id}>
            <button type="button" className="linha-toque flex min-h-12 items-baseline gap-3 py-3 text-left text-[14px]" onClick={() => abrirEdicao(t)}>
              <span className="text-texto-2 shrink-0 text-[12.5px]">{dataCurta(t.data)}</span>
              <span className="min-w-0 flex-1 truncate">{t.descricao}</span>
              <ValorLiquido centavos={efeitoNaConta(t, contaId)} className="shrink-0 font-medium" />
            </button>
          </li>
        ))}
      </ul>
      <VerMais total={sobram.length} limite={limite} onMais={() => setLimite((n) => n + PAGINA)} />
    </Bloco>
  );
}
