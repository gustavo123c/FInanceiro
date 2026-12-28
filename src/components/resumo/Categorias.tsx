import Link from "next/link";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { CategoriaComparada } from "@/lib/financas/analise";

/** Quantas aparecem antes de "Ver mais": as maiores vêm primeiro. */
const A_VISTA = 5;
const pct = (f: number) => `${Math.round(f * 100)}%`;

export function Categorias({
  categorias,
  temAnterior,
  paramMes,
}: {
  categorias: CategoriaComparada[];
  temAnterior: boolean;
  /** Mês e filtro da página, para o link levar aos mesmos lançamentos */
  paramMes: string;
}) {
  const maxCat = Math.max(1, ...categorias.map((c) => c.total));
  const linha = (c: CategoriaComparada) => {
    const v = c.variacao;
    return (
      <li key={c.categoria}>
        <Link href={`/transacoes?${paramMes}categoria=${encodeURIComponent(c.categoria)}`} className="linha-toque toque block py-2.5">
          <span className="flex items-baseline gap-3 text-[15px]">
            <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
            {temAnterior && (
              <span className="tabular text-texto-3 text-[13px]" title={`Antes: ${formatarBRL(c.anterior)}`}>
                {v === null ? "novo" : `${v > 0 ? "▲" : v < 0 ? "▼" : "="} ${Math.abs(Math.round(v * 100))}%`}
              </span>
            )}
            <span className="valor font-medium">{formatarBRL(c.total)}</span>
            <span className="tabular text-texto-3 w-9 text-right text-[13px]">{pct(c.participacao)}</span>
          </span>
          <span className="mt-2 mr-12 block h-1.5" aria-hidden>
            <span className="bg-marca barra-cresce block h-full rounded-full" style={{ width: `${Math.max(1, (c.total / maxCat) * 100)}%` }} />
          </span>
        </Link>
      </li>
    );
  };
  return (
    <section aria-labelledby="titulo-cats" className="painel">
      <h2 id="titulo-cats" className="titulo-secao mb-2">
        Para onde foi
      </h2>
      {categorias.length === 0 ? <p className="text-texto-2 text-[15px]">Nenhum gasto no período.</p> : <ul>{categorias.slice(0, A_VISTA).map(linha)}</ul>}
      {categorias.length > A_VISTA && (
        <details className="group">
          <summary className="text-marca flex min-h-11 w-fit cursor-pointer list-none items-center text-[15px] font-medium group-open:hidden hover:underline [&::-webkit-details-marker]:hidden">
            Ver mais {categorias.length - A_VISTA}
          </summary>
          <ul>{categorias.slice(A_VISTA).map(linha)}</ul>
        </details>
      )}
    </section>
  );
}
