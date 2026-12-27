"use client";

import type { TransacaoVista } from "@/lib/tipos-app";
import type { ModoCartao } from "@/lib/financas/tipos";
import { agruparPorDia, efeitoNoSaldo } from "@/lib/financas/lista";
import { rotuloDiaLongo } from "@/lib/financas/periodo";
import { ValorLiquido } from "@/components/ui/Valor";
import { Dia } from "@/components/ui/Dia";
import { LinhaTransacao } from "./LinhaTransacao";

/** Lista por dia, com o dia na margem. Ele fica à vista enquanto os lançamentos daquele dia passam. */
export function ListaTransacoes({
  transacoes,
  hoje,
  modo,
  selecionadas,
  alternar,
  deslizar,
  abertasForaDaSoma,
}: {
  transacoes: TransacaoVista[];
  hoje: string;
  modo: ModoCartao;
  selecionadas?: Set<string>;
  alternar?: (id: string, intervalo: boolean) => void;
  deslizar?: boolean;
  /** A soma no alto da lista não inclui o que ainda não aconteceu */
  abertasForaDaSoma?: boolean;
}) {
  const grupos = agruparPorDia(transacoes);
  // A mesma conta em todas as linhas não diz nada: só aparece quando há mais de uma na lista.
  const comConta = new Set(transacoes.map((t) => t.contaNome)).size > 1;
  const comMes = new Set(grupos.map((g) => g.dia?.slice(0, 7)).filter(Boolean)).size > 1;
  return (
    <div className="border-borda-forte border-b">
      {grupos.map((g) => {
        const liquido = g.itens.reduce((s, t) => s + efeitoNoSaldo(t, modo), 0);
        // Sem o dia do pagamento, mas com vencimento ou combinado: ainda não aconteceu.
        const emAberto = !g.dia && g.itens.every((t) => t.status !== "pago");
        const rotulo = emAberto ? "Em aberto" : rotuloDiaLongo(g.dia, hoje);
        return (
          <section
            key={g.dia ?? "sem-data"}
            aria-label={rotulo}
            className="border-borda-forte grid grid-cols-[44px_minmax(0,1fr)] border-t md:grid-cols-[116px_minmax(0,1fr)]"
          >
            <header>
              <div className="sticky top-[var(--topo-lista,8.25rem)] pt-3 md:pl-2 lg:top-[var(--topo-lista,11rem)]">
                <Dia dia={g.dia} hoje={hoje} comMes={comMes} semDia={emAberto ? ["em", "aberto"] : undefined} />
                <h3 className="sr-only">{rotulo}</h3>
                {!g.dia
                  ? abertasForaDaSoma && <span className="text-texto-3 mt-2 block text-[12px] max-md:sr-only">fora da soma</span>
                  : g.itens.length > 1 && <ValorLiquido centavos={liquido} className="mt-2 block text-[12px] max-md:hidden" />}
              </div>
            </header>
            <ul className="min-w-0 [&>li:first-child]:border-t-0">
              {g.itens.map((t) => (
                <LinhaTransacao
                  key={t.id}
                  t={t}
                  modo={modo}
                  deslizar={deslizar}
                  comConta={comConta}
                  selecao={selecionadas && alternar ? { marcada: selecionadas.has(t.id), ativa: selecionadas.size > 0, alternar } : undefined}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
