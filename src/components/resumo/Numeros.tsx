import { taxaDeEconomia } from "@/lib/financas/analise";
import { formatarBRL, variacaoPercentual } from "@/lib/financas/dinheiro";
import type { Resumo } from "@/lib/financas/calculos";

const pct = (f: number) => `${Math.round(f * 100)}%`;

/** Quanto mudou. Com o que se compara está dito uma vez só, no alto da lista. */
function Variacao({ atual, anterior, bomSubir }: { atual: number; anterior: number; bomSubir?: boolean }) {
  const v = variacaoPercentual(atual, anterior);
  if (v === null) return null;
  return (
    <span className={`tabular text-[13px] ${bomSubir && v > 0 ? "text-entrada" : "text-texto-2"}`}>
      <span aria-hidden>{v > 0 ? "▲" : v < 0 ? "▼" : "="}</span> <span className="sr-only">{v > 0 ? "subiu" : v < 0 ? "caiu" : "igual,"}</span> {Math.abs(v)}%
    </span>
  );
}

/** Os totais do período. `anterior` null = não há com o que comparar. */
export function Numeros({ atual, anterior }: { atual: Resumo; anterior: Resumo | null }) {
  const taxa = taxaDeEconomia(atual);
  const taxaAnt = anterior && taxaDeEconomia(anterior);
  return (
    <dl>
      {(
        [
          ["Entradas", atual.entradas, anterior?.entradas, true],
          ["Gastos", atual.saidas, anterior?.saidas, false],
          ["Investido", atual.investido, anterior?.investido, true],
          ["Saldo", atual.saldo, anterior?.saldo, true],
        ] as const
      ).map(([rotulo, v, a, bom]) => (
        <div key={rotulo} className="linha-resumo">
          <dt className="min-w-0 flex-1 text-[15px]">{rotulo}</dt>
          <dd className="flex items-baseline gap-3">
            {a !== undefined && <Variacao atual={v} anterior={a} bomSubir={bom} />}
            <span className="valor text-[17px] font-medium">{formatarBRL(v)}</span>
          </dd>
        </div>
      ))}
      {taxa !== null && (
        <div className="linha-resumo">
          <dt className="min-w-0 flex-1 text-[15px]">
            Taxa de economia
            <span className="text-texto-3 block text-[13px]">
              {taxaAnt !== null ? `antes, ${pct(taxaAnt)}` : taxa < 0 ? "você gastou mais do que entrou" : "do que entrou não virou gasto"}
            </span>
          </dt>
          <dd className="valor text-[17px] font-medium">{pct(taxa)}</dd>
        </div>
      )}
    </dl>
  );
}
