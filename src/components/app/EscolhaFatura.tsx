"use client";

import { CATEGORIA_CARTAO } from "@/lib/financas/categorias";
import type { DadosApp } from "@/lib/tipos-app";
import type { EstadoLancamento } from "./CamposLancamento";

/**
 * Quem conta o cartão por compra não soma a fatura, para não contar duas vezes. Mas se as compras dela
 * não foram anotadas, a fatura é o único registro do gasto: aqui a pessoa diz que ela conta.
 */
export function EscolhaFatura({ estado, mudar, dados }: { estado: EstadoLancamento; mudar: (p: Partial<EstadoLancamento>) => void; dados: DadosApp }) {
  const doCartao = dados.categorias.find((c) => c.id === estado.categoriaId)?.nome === CATEGORIA_CARTAO;
  if (estado.tipo !== "saida" || dados.perfil.modo_cartao !== "por_compra" || !(doCartao || estado.fatura)) return null;
  const conta = !(estado.fatura ?? true);
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px]">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--marca)]" checked={conta} onChange={(e) => mudar({ fatura: !e.target.checked })} />
      <span>
        Contar esta fatura como gasto
        <span className="text-texto-2 block text-[13px]">
          {conta ? "Entra nas somas do mês." : "Hoje ela fica fora das somas."} Marque só se as compras dela não estão no Saldo: se estiverem, o gasto conta em
          dobro.
        </span>
      </span>
    </label>
  );
}
