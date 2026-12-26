"use client";

import { useMemo, useTransition } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { conciliarPares, reabrirItens, rejeitarSugestao, voltarSugestao } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import type { DadosConciliacao } from "@/lib/dados";
import { efeitoNaConta, sugerirPares } from "@/lib/financas/conciliacao";
import { formatarData } from "@/lib/financas/datas";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import { LinhaPar } from "./LinhaPar";
import { semQueda } from "@/lib/acao-cliente";

const MOSTRAR = 8;

/** O que falta conciliar numa conta: sugestões para decidir aqui mesmo, e o resto com atalho para a conta. */
export function PendenciasDaConta({ conta, pendentes, candidatos, negados }: Pick<DadosConciliacao, "conta" | "pendentes" | "candidatos" | "negados">) {
  const { toast } = useApp();
  const [ocupado, iniciar] = useTransition();
  const pares = useMemo(
    () =>
      sugerirPares(
        pendentes,
        candidatos.map((t) => ({ ...t, efeito: efeitoNaConta(t, conta.id) })),
        new Set(negados),
      ),
    [pendentes, candidatos, negados, conta.id],
  );
  const itens = new Map(pendentes.map((i) => [i.id, i]));
  const lancamentos = new Map(candidatos.map((t) => [t.id, t]));
  const comPar = new Set(pares.map((p) => p.item));
  const soltos = pendentes.filter((i) => !comPar.has(i.id));

  const rodar = (f: () => Promise<{ ok: true } | { ok: false; erro: string }>, mensagem?: string, desfazer?: () => void) =>
    iniciar(async () => {
      const r = await semQueda(f);
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else if (mensagem) toast({ mensagem, acao: desfazer && { rotulo: "Desfazer", executar: desfazer } });
    });

  return (
    <section aria-label={conta.nome} className="solta">
      <Link href={`/contas/${conta.id}`} className="linha-toque border-borda flex items-center gap-3 border-b py-3">
        <span className="min-w-0 flex-1">
          <h2 className="titulo-secao truncate">{conta.nome}</h2>
          <span className="text-texto-2 block text-[13px]">
            {pendentes.length} {pendentes.length === 1 ? "item" : "itens"} do extrato para conciliar, {pares.length} com sugestão
          </span>
        </span>
        <span className="text-marca text-[13px] font-medium">Abrir conta</span>
        <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
      </Link>
      <ul className="divide-borda divide-y">
        {pares.slice(0, MOSTRAR).map((p) => (
          <LinhaPar
            key={p.item}
            par={p}
            item={itens.get(p.item)!}
            lancamento={lancamentos.get(p.transacao)!}
            ocupado={ocupado}
            onConfirmar={() =>
              rodar(
                () => conciliarPares([{ item: p.item, transacao: p.transacao }]),
                "Conciliado",
                () => rodar(() => reabrirItens([p.item])),
              )
            }
            onRecusar={() =>
              rodar(
                () => rejeitarSugestao(p.item, p.transacao),
                "Sugestão recusada",
                () => rodar(() => voltarSugestao(p.item, p.transacao)),
              )
            }
          />
        ))}
        {soltos.slice(0, MOSTRAR).map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 py-3 text-[14px]">
            <span className="min-w-0 flex-1 truncate">{descricaoLimpa(i.descricao)}</span>
            <ValorLiquido centavos={i.valorCentavos} className="font-medium" />
            <span className="text-texto-3 w-full text-[12.5px]">{formatarData(i.data)} · Sem lançamento parecido</span>
          </li>
        ))}
      </ul>
      {(pares.length > MOSTRAR || soltos.length > 0) && (
        <Link
          href={`/contas/${conta.id}`}
          className="text-marca border-borda flex min-h-11 items-center justify-center border-t px-4 text-center text-[13px] font-medium"
        >
          {pares.length > MOSTRAR ? `Ver as ${pares.length} sugestões e o resto em ${conta.nome}` : `Lançar o que falta em ${conta.nome}`}
        </Link>
      )}
    </section>
  );
}
