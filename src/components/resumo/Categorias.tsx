import Link from "next/link";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { RoscaCategorias } from "@/components/graficos/RoscaCategorias";
import type { CategoriaComparada } from "@/lib/financas/analise";

const pct = (f: number) => `${Math.round(f * 100)}%`;

export function Categorias({
  categorias,
  cores,
  temAnterior,
  paramMes,
}: {
  categorias: CategoriaComparada[];
  cores: Map<string, string>;
  temAnterior: boolean;
  /** Mês e filtro da página, para o link levar aos mesmos lançamentos */
  paramMes: string;
}) {
  const maxCat = Math.max(1, ...categorias.map((c) => c.total));
  return (
    <section aria-labelledby="titulo-cats" className="painel min-w-0 lg:col-span-7">
      <h2 id="titulo-cats" className="titulo-secao">
        Em que categorias gastei?
      </h2>
      <p className="text-texto-2 mt-0.5 mb-4 text-[13px]">{temAnterior ? "A parte de cada uma e quanto mudou." : "A parte de cada uma no total."}</p>
      {categorias.length === 0 ? (
        <p className="text-texto-2 text-[14px]">Nenhum gasto no período.</p>
      ) : (
        <>
          <div className="mb-4">
            <RoscaCategorias
              itens={categorias.map((c) => ({ categoria: c.categoria, total: c.total, cor: cores.get(c.categoria) ?? "var(--texto-3)" }))}
              total={categorias.reduce((s, c) => s + c.total, 0)}
            />
          </div>
          <ul className="-mx-2">
            {categorias.map((c) => {
              const cor = cores.get(c.categoria) ?? "var(--texto-3)";
              const v = c.variacao;
              return (
                <li key={c.categoria}>
                  <Link
                    href={`/transacoes?${paramMes}categoria=${encodeURIComponent(c.categoria)}`}
                    className="hover:bg-superficie-2 block rounded-lg px-2 py-2"
                  >
                    <div className="flex items-center gap-2 text-[14px]">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                      <span className="valor font-medium">{formatarBRL(c.total)}</span>
                      <span className="tabular text-texto-3 w-10 text-right text-[12px]">{pct(c.participacao)}</span>
                      {temAnterior && (
                        <span
                          className={`tabular w-14 text-right text-[12px] ${v === null ? "text-texto-3" : "text-texto-2"}`}
                          title={`Antes: ${formatarBRL(c.anterior)}`}
                        >
                          {v === null ? "novo" : `${v > 0 ? "▲" : v < 0 ? "▼" : "="} ${Math.abs(Math.round(v * 100))}%`}
                        </span>
                      )}
                    </div>
                    <div className={`bg-superficie-2 mt-1.5 ml-4 h-1.5 rounded-full ${temAnterior ? "mr-28" : "mr-12"}`}>
                      <div className="h-full rounded-full" style={{ width: `${Math.max(2, (c.total / maxCat) * 100)}%`, background: cor }} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
