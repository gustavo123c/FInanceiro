"use client";

import Link from "next/link";
import { ArrowRight, CalendarRange } from "lucide-react";
import type { RespostaAssistente } from "@/app/acoes-assistente";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { ValorTransacao } from "@/components/ui/Valor";
import { useApp } from "./contexto";

const RE_DINHEIRO = /((?:− |-)?R\$\s[\d.]+,\d{2})/;

/** Texto com os valores em destaque; com "esconder valores" ligado, eles ficam borrados como no resto do site. */
function ComValores({ texto }: { texto: string }) {
  return texto.split(RE_DINHEIRO).map((parte, i) =>
    i % 2 ? (
      <span key={i} className="valor font-semibold whitespace-nowrap">
        {parte}
      </span>
    ) : (
      parte
    ),
  );
}

/** Uma resposta do "Pergunte": texto, barras, lançamentos, datas usadas e atalho para a lista. */
export function RespostaPergunta({ resposta: r, onSair }: { resposta: RespostaAssistente; onSair: () => void }) {
  const { dados } = useApp();
  const cor = (nome: string) => dados.categorias.find((c) => c.nome === nome)?.cor ?? "var(--marca)";
  const maior = Math.max(1, ...(r.barras ?? []).map((b) => b.valor));

  return (
    <div className="pergunta-resposta space-y-3 rounded-2xl rounded-tl-md px-4 py-3.5 text-[14px] leading-relaxed">
      <p className="text-[15px] whitespace-pre-line">
        <ComValores texto={r.texto} />
      </p>

      {!!r.barras?.length && (
        <ul className="space-y-2.5">
          {r.barras.map((b) => (
            <li key={b.nome}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate">{b.nome}</span>
                <span className="shrink-0">
                  {b.detalhe && <span className="text-texto-3 mr-2 text-[12px]">{b.detalhe}</span>}
                  <span className="valor font-medium">{formatarBRL(b.valor)}</span>
                </span>
              </div>
              <div className="bg-superficie-3 mt-1 h-1.5 overflow-hidden rounded-full" aria-hidden>
                <div
                  className="barra-cresce h-full rounded-full"
                  style={{ width: `${Math.max(b.valor > 0 ? 2 : 0, (b.valor / maior) * 100)}%`, background: cor(b.nome) }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {!!r.itens?.length && (
        <ul className="text-texto-2 space-y-1 text-[13.5px]">
          {r.itens.map((x) => (
            <li key={x} className="flex gap-2">
              <span aria-hidden className="bg-marca mt-[9px] size-1 shrink-0 rounded-full" />
              <span className="min-w-0">
                <ComValores texto={x} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {!!r.lancamentos?.length && (
        <ul className="divide-borda border-borda divide-y border-y">
          {r.lancamentos.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ background: l.tipo === "entrada" ? "var(--entrada)" : cor(l.categoria ?? "") }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] leading-snug font-medium">{l.descricao}</span>
                <span className="text-texto-3 block truncate text-[12px] leading-snug">
                  {l.data && `${l.data.slice(8)}/${l.data.slice(5, 7)}`}
                  {l.categoria && l.categoria !== l.descricao && ` · ${l.categoria}`}
                </span>
              </span>
              <ValorTransacao tipo={l.tipo} centavos={l.valorCentavos} className="shrink-0 text-[13.5px]" />
            </li>
          ))}
        </ul>
      )}

      {(r.link || r.periodo) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {r.periodo && (
            <span className="text-texto-3 inline-flex items-center gap-1.5 text-[12px]">
              <CalendarRange className="size-3.5 shrink-0" aria-hidden /> {r.periodo}
            </span>
          )}
          {r.link && (
            <Link
              href={r.link.href}
              onClick={onSair}
              className="text-marca inline-flex min-h-11 items-center gap-1 text-[13px] font-medium hover:underline md:min-h-8"
            >
              {r.link.rotulo} <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
      )}

      {r.fonte === "ia" && <p className="text-texto-3 text-[11.5px]">Resposta gerada por IA a partir dos seus números. Confira antes de decidir.</p>}
    </div>
  );
}
