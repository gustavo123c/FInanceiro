"use client";

import { useMemo, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { conciliarPares, ignorarItens, reabrirItens, rejeitarSugestao, voltarSugestao } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { Dobra } from "@/components/ui/Dobra";
import { ValorLiquido } from "@/components/ui/Valor";
import type { DadosConciliacao } from "@/lib/dados";
import { efeitoNoPar, sugerirPares } from "@/lib/financas/conciliacao";
import { dataCurta } from "@/lib/financas/datas";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import { LinhaPar } from "./LinhaPar";
import { DeAntes, plural, quais } from "./PecasConciliacao";
import { semQueda } from "@/lib/acao-cliente";

const MOSTRAR = 8;

/** O que falta conciliar numa conta: sugestões para decidir aqui mesmo, e o resto com atalho para a conta. */
export function PendenciasDaConta({
  conta,
  pendentes,
  candidatos,
  negados,
  desde,
}: Pick<DadosConciliacao, "conta" | "pendentes" | "candidatos" | "negados" | "desde">) {
  const { toast, podeEditar } = useApp();
  const [ocupado, iniciar] = useTransition();
  const pares = useMemo(
    () =>
      sugerirPares(
        pendentes,
        candidatos.map((t) => ({ ...t, efeito: efeitoNoPar(t, conta.id) })),
        new Set(negados),
      ),
    [pendentes, candidatos, negados, conta.id],
  );
  const itens = new Map(pendentes.map((i) => [i.id, i]));
  const lancamentos = new Map(candidatos.map((t) => [t.id, t]));
  const comPar = new Set(pares.map((p) => p.item));
  const semPar = pendentes.filter((i) => !comPar.has(i.id));
  const antigos = desde ? semPar.filter((i) => i.data < desde) : [];
  const soltos = desde ? semPar.filter((i) => i.data >= desde) : semPar;
  const certos = pares.filter((p) => p.certeza);

  const rodar = (f: () => Promise<{ ok: true } | { ok: false; erro: string }>, mensagem?: string, desfazer?: () => void) =>
    iniciar(async () => {
      const r = await semQueda(f);
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else if (mensagem) toast({ mensagem, acao: desfazer && { rotulo: "Desfazer", executar: desfazer } });
    });

  const confirmar = (lista: typeof pares) =>
    rodar(
      () => conciliarPares(lista.map(({ item, transacao }) => ({ item, transacao }))),
      plural(lista.length, "lançamento conferido", "lançamentos conferidos"),
      () => rodar(() => reabrirItens(lista.map((p) => p.item))),
    );
  const ignorar = (lista: string[]) =>
    rodar(
      () => ignorarItens(lista),
      plural(lista.length, "item ignorado", "itens ignorados"),
      () => rodar(() => reabrirItens(lista)),
    );

  return (
    <section aria-label={conta.nome}>
      <Link href={`/contas/${conta.id}`} className="linha-toque flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <h2 className="titulo-secao truncate">{conta.nome}</h2>
          <span className="text-texto-2 block text-[13px]">
            {pendentes.length} {pendentes.length === 1 ? "item" : "itens"} do extrato para conciliar{pares.length > 0 && `, ${pares.length} com sugestão`}
          </span>
        </span>
        <span className="sr-only">Abrir conta</span>
        <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
      </Link>
      {podeEditar && antigos.length > 0 && (
        <DeAntes quantos={antigos.length} desde={desde!} ocupado={ocupado} onIgnorar={() => ignorar(antigos.map((i) => i.id))} />
      )}
      {podeEditar && certos.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <p className="text-texto-2 min-w-0 flex-1 basis-52 text-[13px]">{certos.length} já estão nos seus lançamentos, com o mesmo valor e data próxima.</p>
          <button type="button" className="btn btn-primario btn-sm" disabled={ocupado} onClick={() => confirmar(certos)}>
            <Check className="size-4" aria-hidden /> Confirmar {quais(certos.length, pares.length)}
          </button>
        </div>
      )}
      <ul className="divide-borda divide-y">
        {pares.slice(0, MOSTRAR).map((p) => (
          <LinhaPar
            key={p.item}
            par={p}
            item={itens.get(p.item)!}
            lancamento={lancamentos.get(p.transacao)!}
            ocupado={ocupado}
            onConfirmar={() => confirmar([p])}
            onRecusar={() =>
              rodar(
                () => rejeitarSugestao(p.item, p.transacao),
                "Sugestão recusada",
                () => rodar(() => voltarSugestao(p.item, p.transacao)),
              )
            }
          />
        ))}
      </ul>
      {pares.length > MOSTRAR && (
        <Link href={`/contas/${conta.id}`} className="text-marca flex min-h-11 items-center text-[15px] font-medium hover:underline">
          Ver as {pares.length} sugestões
        </Link>
      )}
      {soltos.length > 0 && (
        <Dobra titulo="Sem lançamento parecido" valor={soltos.length} aberta={!pares.length && !antigos.length}>
          <ul>
            {soltos.slice(0, MOSTRAR).map((i) => (
              <li key={i.id} className="flex items-baseline gap-3 py-2.5 text-[15px]">
                <span className="text-texto-3 w-12 shrink-0 text-[13px]">{dataCurta(i.data)}</span>
                <span className="min-w-0 flex-1 truncate">{descricaoLimpa(i.descricao)}</span>
                <ValorLiquido centavos={i.valorCentavos} className="font-medium" />
              </li>
            ))}
          </ul>
          <Link href={`/contas/${conta.id}`} className="text-marca flex min-h-11 items-center text-[15px] font-medium hover:underline">
            Lançar o que falta em {conta.nome}
          </Link>
        </Dobra>
      )}
    </section>
  );
}
