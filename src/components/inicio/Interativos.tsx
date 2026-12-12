"use client";

import { useTransition } from "react";
import Link from "next/link";
import { CalendarClock, CreditCard, FileSpreadsheet, Plus, Repeat } from "lucide-react";
import type { TransacaoVista } from "@/lib/tipos-app";
import { lancarRecorrencia } from "@/app/acoes";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { useApp } from "@/components/app/contexto";

export function BotaoAdicionar({ rotulo = "Adicionar", className = "btn btn-primario" }: { rotulo?: string; className?: string }) {
  const { abrirAdicionar } = useApp();
  return (
    <button type="button" className={className} onClick={() => abrirAdicionar()}>
      <Plus className="size-4" strokeWidth={2.5} aria-hidden /> {rotulo}
    </button>
  );
}

export function EstadoVazio({ rotuloMes, temHistorico }: { rotuloMes: string; temHistorico: boolean }) {
  return (
    <section className="card mx-auto max-w-xl px-6 py-12 text-center">
      <div className="bg-marca-suave text-marca mx-auto mb-5 grid size-14 place-items-center rounded-2xl">
        <Plus className="size-7" strokeWidth={2.2} aria-hidden />
      </div>
      <h1 className="text-[24px] font-semibold tracking-tight">{temHistorico ? `Nada lançado em ${rotuloMes}` : "Comece pelo seu primeiro gasto"}</h1>
      <p className="text-texto-2 mx-auto mt-2 max-w-sm text-[14px]">
        Digite algo como <b className="text-texto">“uber 23,50 ontem”</b> ou importe a planilha do banco. O site organiza e calcula para você.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <BotaoAdicionar rotulo="Adicionar lançamento" />
        <Link href="/adicionar/planilha" className="btn btn-secundario">
          <FileSpreadsheet className="size-4" aria-hidden /> Importar planilha
        </Link>
      </div>
      <p className="text-texto-3 mt-6 text-[12px]">
        Atalho: aperte <kbd>N</kbd> em qualquer tela.
      </p>
    </section>
  );
}

export function AlertaSemData({ itens }: { itens: TransacaoVista[] }) {
  const { abrirEdicao } = useApp();
  if (!itens.length) return null;
  return (
    <section className="card flex items-start gap-3 p-4" aria-label="Lançamentos sem data">
      <CalendarClock className="text-alerta mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-[14px]">
        <p className="font-medium">{itens.length === 1 ? "1 lançamento sem data" : `${itens.length} lançamentos sem data`}</p>
        <p className="text-texto-2 text-[13px]">Ficam fora dos totais até você escolher a data.</p>
        <ul className="mt-2 space-y-1">
          {itens.slice(0, 3).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => abrirEdicao(t)}
                className="hover:bg-superficie-2 toque flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left md:min-h-0"
              >
                <span className="truncate">{t.descricao}</span>
                <span className="valor text-texto-2">{formatarBRL(t.valorCentavos)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export interface Pagamento {
  id: string | null; // recorrência (pode ser lançada) ou null (fatura do cartão)
  descricao: string;
  data: string;
  rotuloData: string;
  valorCentavos: number | null;
  tipo: "recorrencia" | "fatura";
}

export function ProximosPagamentos({ itens }: { itens: Pagamento[] }) {
  const { toast } = useApp();
  const [pendente, iniciar] = useTransition();
  return (
    <section className="card p-5" aria-labelledby="titulo-proximos">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="titulo-proximos" className="titulo-secao">
          O que vence nos próximos dias?
        </h2>
        <Link href="/ajustes#recorrencias" className="text-texto-2 hover:text-texto -my-3 flex min-h-11 items-center px-1 text-[13px]">
          Gerenciar
        </Link>
      </div>
      {itens.length === 0 ? (
        <p className="text-texto-2 text-[13px]">
          Nada nos próximos 30 dias. Cadastre contas fixas em{" "}
          <Link className="inline-block py-3 underline md:py-0" href="/ajustes#recorrencias">
            Ajustes › Recorrências
          </Link>
          .
        </p>
      ) : (
        <ul className="-mx-2">
          {itens.map((p) => (
            <li key={`${p.tipo}-${p.id ?? p.data}`} className="flex items-center gap-3 rounded-lg px-2 py-2">
              <span className="bg-superficie-2 text-texto-2 grid size-8 shrink-0 place-items-center rounded-full">
                {p.tipo === "fatura" ? <CreditCard className="size-4" aria-hidden /> : <Repeat className="size-4" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{p.descricao}</span>
                <span className="text-texto-3 block text-[12px]">{p.rotuloData}</span>
              </span>
              {p.valorCentavos !== null && <span className="valor text-[14px]">{formatarBRL(p.valorCentavos)}</span>}
              {p.id && (
                <button
                  type="button"
                  disabled={pendente}
                  className="btn btn-secundario btn-sm"
                  onClick={() =>
                    iniciar(async () => {
                      const r = await lancarRecorrencia(p.id!);
                      toast(r.ok ? { mensagem: r.mensagem } : { mensagem: "erro" in r ? r.erro : "Erro", tipo: "erro" });
                    })
                  }
                >
                  Lançar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
