"use client";

import { useState, useTransition } from "react";
import { Ban, CalendarClock, Check, Download, MessageCircle, Plus, RotateCcw } from "lucide-react";
import { darBaixa, desfazerBaixa } from "@/app/acoes-baixa";
import { reabrirLancamentos } from "@/app/acoes-lancamentos";
import { baixar } from "@/lib/exportar";
import { formatarData, prazo } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { dataReferencia, rotuloSituacao, situacaoDe, type Situacao } from "@/lib/financas/gerencial";
import { csvContas } from "@/lib/relatorios-csv";
import type { TransacaoVista } from "@/lib/tipos-app";
import { Folha } from "@/components/ui/Folha";
import { Dia } from "@/components/ui/Dia";
import { CobrarPix } from "@/components/app/CobrarPix";
import { useApp } from "@/components/app/contexto";
import { agruparPorPessoa, type Devedor } from "@/lib/financas/cobranca";
import { NovaConta } from "./NovaConta";
import { semQueda } from "@/lib/acao-cliente";

const TOM: Record<Situacao, string> = { aberta: "info", vencida: "alerta", paga: "ok", cancelada: "apagado" };

export function SeloSituacao({ situacao, tipo }: { situacao: Situacao; tipo: TransacaoVista["tipo"] }) {
  return (
    <span className="selo shrink-0" data-tom={TOM[situacao]}>
      {rotuloSituacao(situacao, tipo)}
    </span>
  );
}

export function BotaoNovaConta({ tipo, hoje }: { tipo: "saida" | "entrada"; hoje: string }) {
  const { podeEditar } = useApp();
  const [aberta, setAberta] = useState(false);
  if (!podeEditar) return null;
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberta(true)}>
        <Plus className="size-4" aria-hidden />
        <span>
          Nova conta<span className="max-md:sr-only"> a {tipo === "saida" ? "pagar" : "receber"}</span>
        </span>
      </button>
      <NovaConta tipo={tipo} hoje={hoje} aberta={aberta} onFechar={() => setAberta(false)} />
    </>
  );
}

export function ListaContas({
  contas,
  tipo,
  hoje,
  vazio,
  explicar,
}: {
  contas: TransacaoVista[];
  tipo: "saida" | "entrada";
  hoje: string;
  vazio: string;
  /** Lista vazia sem filtro: diz para que serve. */ explicar?: boolean;
}) {
  const { podeEditar, abrirEdicao, cancelar, toast, destacado } = useApp();
  const [pagando, setPagando] = useState<TransacaoVista | null>(null);
  const [cobrando, setCobrando] = useState<Devedor | null>(null);
  const [data, setData] = useState(hoje);
  const [pendente, iniciar] = useTransition();
  const verbo = tipo === "saida" ? "paga" : "recebida";

  const baixa = (t: TransacaoVista) =>
    iniciar(async () => {
      const r = await semQueda(() => darBaixa(t.id, data));
      if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível salvar.", tipo: "erro" });
      setPagando(null);
      toast({
        mensagem: `${t.descricao} marcada como ${verbo}`,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            if (!(await semQueda(() => desfazerBaixa(t.id, r.antes))).ok) toast({ mensagem: "Não foi possível desfazer.", tipo: "erro" });
          },
        },
      });
    });
  const reabrir = (t: TransacaoVista) =>
    iniciar(async () => {
      const r = await semQueda(() => reabrirLancamentos([t.id]));
      toast(r.ok ? { mensagem: `${t.descricao} reaberta` } : { mensagem: "Não foi possível reabrir.", tipo: "erro" });
    });

  if (!contas.length)
    return (
      <div className="solta vazio">
        <span className="vazio-icone">
          <CalendarClock className="size-5" aria-hidden />
        </span>
        <p className="font-medium">{vazio}</p>
        {explicar && (
          <p className="text-texto-2 max-w-sm text-[13px]">
            {tipo === "saida"
              ? "Anote boletos e contas com o dia do vencimento. Eles aparecem na Visão geral antes de vencer e entram na previsão do saldo."
              : "Anote o que vão te pagar e quando. Aparece na Visão geral perto do dia e entra na previsão do saldo."}
          </p>
        )}
      </div>
    );

  return (
    <section aria-label="Contas" className="solta">
      <div className="border-borda flex items-center justify-between gap-3 border-b py-2.5">
        <p className="text-texto-2 text-[13px]">
          {contas.length} {contas.length === 1 ? "conta" : "contas"} ·{" "}
          <span className="valor">{formatarBRL(contas.reduce((s, t) => s + t.valorCentavos, 0))}</span>
        </p>
        <button
          type="button"
          className="btn btn-fantasma btn-sm"
          onClick={() => baixar(`${tipo === "saida" ? "contas-a-pagar" : "contas-a-receber"}-${hoje}.csv`, csvContas(contas, hoje))}
        >
          <Download className="size-4" aria-hidden /> Exportar CSV
        </button>
      </div>
      <ul className="divide-borda divide-y">
        {contas.map((t) => {
          const situacao = situacaoDe(t, hoje);
          const ref = t.vencimento ?? dataReferencia(t);
          // Cobrar fala com alguém: sem o nome da pessoa, não há a quem escrever.
          const cobrar = situacao === "vencida" && t.tipo === "entrada" && t.pessoa ? () => setCobrando(agruparPorPessoa([t])[0]) : null;
          return (
            <li key={t.id} className={`flex items-center gap-x-3 py-2 md:gap-x-4 md:py-3 ${destacado === t.id ? "bg-marca-suave" : ""}`}>
              <span className="w-[26px] shrink-0 md:w-10">
                <Dia dia={ref} hoje={hoje} comMes tom={situacao === "vencida" ? "text-perigo" : ""} />
              </span>
              <div className="min-w-0 flex-1">
                <button type="button" className="block w-full py-1 text-left" onClick={() => abrirEdicao(t)}>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-medium hover:underline">{t.descricao}</span>
                    {/* Aberta e vencida já se leem na data e no prazo. */}
                    {situacao !== "aberta" && situacao !== "vencida" && <SeloSituacao situacao={situacao} tipo={t.tipo} />}
                  </span>
                  <span className="text-texto-3 mt-0.5 block text-[13px]">
                    {[
                      ref
                        ? `${ref < hoje ? "Venceu" : "Vence"} ${situacao === "aberta" || situacao === "vencida" ? prazo(ref, hoje) : `em ${formatarData(ref)}`}`
                        : "Sem data",
                      situacao === "paga" && t.data ? `${verbo} em ${formatarData(t.data)}` : null,
                      t.pessoa,
                      t.categoria,
                      t.centroCusto,
                      t.empreendimento,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
                {cobrar && (
                  <button type="button" className="text-marca -mb-1 flex min-h-11 items-center gap-1.5 text-[14px] font-medium md:hidden" onClick={cobrar}>
                    <MessageCircle className="size-4" aria-hidden /> Cobrar {t.pessoa!.split(" ")[0]}
                  </button>
                )}
              </div>
              {cobrar && (
                <button type="button" className="btn btn-fantasma btn-sm shrink-0 max-md:hidden" aria-label={`Cobrar ${t.pessoa}`} onClick={cobrar}>
                  <MessageCircle className="size-4" aria-hidden /> Cobrar
                </button>
              )}
              <span className="flex shrink-0 items-center gap-3 md:gap-4">
                <span className="valor text-[15px] font-medium">{formatarBRL(t.valorCentavos)}</span>
                {podeEditar && (
                  <span className="flex items-center gap-1">
                    {(situacao === "aberta" || situacao === "vencida") && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secundario btn-sm botao-baixa"
                          aria-label={`${tipo === "saida" ? "Paguei" : "Recebi"}: ${t.descricao}`}
                          onClick={() => {
                            setData(hoje);
                            setPagando(t);
                          }}
                        >
                          <Check className="size-4" aria-hidden /> <span>{tipo === "saida" ? "Paguei" : "Recebi"}</span>
                        </button>
                        {/* No celular, cancelar fica dentro do lançamento. */}
                        <button
                          type="button"
                          className="btn btn-fantasma btn-icone size-8 max-md:hidden"
                          aria-label={`Cancelar ${t.descricao}`}
                          data-dica="Cancelar"
                          onClick={() => void cancelar([t.id])}
                        >
                          <Ban className="size-4" />
                        </button>
                      </>
                    )}
                    {situacao === "cancelada" && (
                      <button
                        type="button"
                        className="btn btn-secundario btn-sm"
                        disabled={pendente}
                        aria-label={`Reabrir ${t.descricao}`}
                        onClick={() => reabrir(t)}
                      >
                        <RotateCcw className="size-4" aria-hidden /> Reabrir
                      </button>
                    )}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <CobrarPix devedor={cobrando} onFechar={() => setCobrando(null)} />
      <Folha aberta={!!pagando} onFechar={() => setPagando(null)} titulo={tipo === "saida" ? "Marcar como paga" : "Marcar como recebida"}>
        {pagando && (
          <form
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              baixa(pagando);
            }}
          >
            <p className="text-[14px]">
              {pagando.descricao}, <span className="valor font-medium">{formatarBRL(pagando.valorCentavos)}</span>. O Saldo só registra: nenhum dinheiro é
              movimentado.
            </p>
            <label className="block">
              <span className="rotulo">{tipo === "saida" ? "Paga em" : "Recebida em"}</span>
              <input type="date" className="campo mt-1" required max={hoje} value={data} onChange={(e) => setData(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secundario" onClick={() => setPagando(null)}>
                Voltar
              </button>
              <button className="btn btn-primario" disabled={pendente || !data}>
                {pendente ? "Salvando…" : "Confirmar"}
              </button>
            </div>
          </form>
        )}
      </Folha>
    </section>
  );
}
