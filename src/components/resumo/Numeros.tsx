import { taxaDeEconomia } from "@/lib/financas/analise";
import { formatarBRL, variacaoPercentual } from "@/lib/financas/dinheiro";
import type { Resumo } from "@/lib/financas/calculos";

const pct = (f: number) => `${Math.round(f * 100)}%`;

/** Quanto mudou. Com o que se compara está dito uma vez só, no alto da página. */
function Variacao({ atual, anterior, bomSubir }: { atual: number; anterior: number; bomSubir?: boolean }) {
  const v = variacaoPercentual(atual, anterior);
  if (v === null) return <p className="text-texto-3 mt-1 text-[13px]">sem comparação</p>;
  const cor = v === 0 ? "text-texto-3" : bomSubir && v > 0 ? "text-entrada" : "text-texto-2";
  return (
    <p className={`tabular mt-1 text-[13px] ${cor}`}>
      <span aria-hidden>{v > 0 ? "▲" : v < 0 ? "▼" : "="}</span> <span className="sr-only">{v > 0 ? "subiu" : v < 0 ? "caiu" : "igual,"}</span> {Math.abs(v)}%
    </p>
  );
}

/** Os totais do período. `anterior` null = não há com o que comparar. */
export function Numeros({ atual, anterior }: { atual: Resumo; anterior: Resumo | null }) {
  const taxa = taxaDeEconomia(atual);
  const taxaAnt = anterior && taxaDeEconomia(anterior);
  return (
    <section aria-label="Números do período" className="faixa grid grid-cols-2 lg:grid-cols-5">
      {(
        [
          ["Entradas", atual.entradas, anterior?.entradas, true],
          ["Gastos", atual.saidas, anterior?.saidas, false],
          ["Investido", atual.investido, anterior?.investido, true],
          ["Saldo", atual.saldo, anterior?.saldo, true],
        ] as const
      ).map(([rotulo, v, a, bom]) => (
        <div key={rotulo} className="painel min-w-0">
          <p className="text-texto-3 text-[12px]">{rotulo}</p>
          <p className="valor mt-1 text-[18px] font-medium md:text-[22px]">{formatarBRL(v)}</p>
          {a !== undefined && <Variacao atual={v} anterior={a} bomSubir={bom} />}
        </div>
      ))}
      <div className="painel col-span-2 max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:justify-between max-lg:gap-x-3 lg:col-span-1">
        <p className="text-texto-3 text-[12px]">Taxa de economia</p>
        <p className="valor mt-1 text-[18px] font-medium md:text-[22px]">{taxa === null ? "—" : pct(taxa)}</p>
        <p className="text-texto-3 mt-1 text-[12px] max-lg:mt-0 max-lg:w-full">
          {taxa === null
            ? "Sem entradas no período"
            : taxaAnt !== null
              ? `antes, ${pct(taxaAnt)}`
              : taxa < 0
                ? "você gastou mais do que entrou"
                : "do que entrou não virou gasto"}
        </p>
      </div>
    </section>
  );
}
