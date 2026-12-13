"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { CobrarPix } from "@/components/app/CobrarPix";
import type { TransacaoVista } from "@/lib/tipos-app";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { agruparPorPessoa, type Devedor } from "@/lib/financas/cobranca";

function Linha({ d, cobrar }: { d: Devedor; cobrar?: (d: Devedor) => void }) {
  const inicial = d.nome.trim()[0]?.toUpperCase() ?? "?";
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="bg-superficie-2 text-texto-2 grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-medium" aria-hidden>
        {inicial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{d.nome}</span>
        <span className="text-texto-3 block text-[12px]">
          {d.itens.length} {d.itens.length === 1 ? "lançamento" : "lançamentos"}
        </span>
      </span>
      <span className={`valor shrink-0 text-[14px] ${cobrar ? "text-entrada" : "text-texto-2"}`}>{formatarBRL(d.total)}</span>
      {cobrar && (
        <button
          type="button"
          className="btn btn-secundario btn-sm toque min-h-11 shrink-0 md:min-h-9"
          aria-label={`Cobrar ${d.nome}`}
          onClick={() => {
            navigator.vibrate?.(10);
            cobrar(d);
          }}
        >
          <MessageCircle className="size-4" aria-hidden /> Cobrar
        </button>
      )}
    </li>
  );
}

/** Resumo da fila "Na espera": quanto cada pessoa te deve, com cobrança pronta no WhatsApp. */
export function QuemDeve({ itens }: { itens: TransacaoVista[] }) {
  const [cobrando, setCobrando] = useState<Devedor | null>(null);
  const receber = agruparPorPessoa(itens.filter((t) => t.tipo === "entrada"));
  const pagar = agruparPorPessoa(itens.filter((t) => t.tipo === "saida"));
  if (!receber.length && !pagar.length) return null;
  const total = (g: Devedor[]) => g.reduce((s, d) => s + d.total, 0);
  return (
    <div className="mb-4 grid gap-3 md:grid-cols-2">
      {receber.length > 0 && (
        <section className="card p-4" aria-labelledby="t-quem-deve">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="t-quem-deve" className="titulo-secao">
              Quem te deve
            </h2>
            <span className="valor text-entrada text-[14px]">{formatarBRL(total(receber))}</span>
          </div>
          <p className="text-texto-3 mt-0.5 text-[12px]">“Cobrar” mostra o QR Code do Pix e manda um lembrete pronto no WhatsApp.</p>
          <ul className="divide-borda mt-1 divide-y">
            {receber.map((d) => (
              <Linha key={d.nome} d={d} cobrar={setCobrando} />
            ))}
          </ul>
        </section>
      )}
      {pagar.length > 0 && (
        <section className="card p-4" aria-labelledby="t-voce-deve">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="t-voce-deve" className="titulo-secao">
              Você deve
            </h2>
            <span className="valor text-texto-2 text-[14px]">{formatarBRL(total(pagar))}</span>
          </div>
          <ul className="divide-borda mt-1 divide-y">
            {pagar.map((d) => (
              <Linha key={d.nome} d={d} />
            ))}
          </ul>
        </section>
      )}
      <CobrarPix devedor={cobrando} onFechar={() => setCobrando(null)} />
    </div>
  );
}
