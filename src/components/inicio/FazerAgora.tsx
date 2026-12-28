"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { darBaixa, desfazerBaixa, lancarRecorrencia } from "@/app/acoes-baixa";
import { semQueda } from "@/lib/acao-cliente";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { prazo } from "@/lib/financas/datas";
import type { Tarefa } from "@/lib/financas/tarefas";
import type { TransacaoVista } from "@/lib/tipos-app";
import { BotaoBaixa } from "@/components/transacoes/BotaoBaixa";
import { Dia } from "@/components/ui/Dia";
import { useApp } from "@/components/app/contexto";

/** Três cabem numa olhada; o resto abre em "Ver mais". */
const VISIVEIS = 3;

function LinhaAtalho({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="toque flex min-h-13 items-center gap-3 py-1.5 text-[15px]">
        <span className="flex-1 font-medium">{children}</span>
        <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
      </Link>
    </li>
  );
}

/** Tudo o que pede uma ação, numa lista só: o que venceu, o que vence logo e o que está na espera. */
export function FazerAgora({
  tarefas,
  hoje,
  aprovar,
  semCategoria,
  conferirBanco,
  links,
}: {
  tarefas: Tarefa<TransacaoVista>[];
  hoje: string;
  aprovar: number;
  /** Gastos do mês sem categoria: ficam fora da divisão do Resumo */
  semCategoria: number;
  conferirBanco: number;
  links: { abertos: string; revisao: string; espera: string; semCategoria: string };
}) {
  const { toast, abrirEdicao, podeEditar } = useApp();
  const [pendente, iniciar] = useTransition();
  // Conta fixa entra com a data do vencimento, que pode ser depois de hoje: "Lançar", e não "Paguei".
  const verbo = (t: Tarefa) => (t.acao?.tipo === "lancar" ? "Lançar" : t.entrada ? "Recebi" : "Paguei");

  const pagar = (t: TransacaoVista) =>
    iniciar(async () => {
      const r = await semQueda(() => darBaixa(t.id, hoje));
      if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível salvar.", tipo: "erro" });
      toast({
        mensagem: `${t.descricao}: ${t.tipo === "entrada" ? "recebido" : "pago"} hoje`,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            if (!(await semQueda(() => desfazerBaixa(t.id, r.antes))).ok) toast({ mensagem: "Não foi possível desfazer.", tipo: "erro" });
          },
        },
      });
    });
  const lancar = (id: string, data: string) =>
    iniciar(async () => {
      const r = await semQueda(() => lancarRecorrencia(id, data));
      toast(r.ok ? { mensagem: r.mensagem } : { mensagem: r.erro, tipo: "erro" });
    });

  const linhas = tarefas.map((t) => {
    const lancamento = t.acao && "t" in t.acao ? t.acao.t : null;
    const texto = (
      <>
        <span className="w-[26px] shrink-0 md:w-9">
          <Dia dia={t.data} hoje={hoje} comMes tom={t.atrasada ? "text-perigo" : ""} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{t.descricao}</span>
          <span className={`block text-[13px] ${t.atrasada ? "text-perigo" : "text-texto-3"}`}>
            {t.data === null ? "Sem data certa" : `${t.atrasada ? "Venceu" : "Vence"} ${prazo(t.data, hoje)}`}
          </span>
        </span>
        {t.valorCentavos !== null && (
          <span className={`valor shrink-0 text-[15px] font-medium ${t.entrada ? "text-entrada" : ""}`}>
            {formatarBRL(t.valorCentavos, { sinal: t.entrada })}
          </span>
        )}
      </>
    );
    return (
      <li key={t.chave} className="flex min-h-13 items-center gap-3 py-1.5">
        {lancamento ? (
          <button type="button" className="toque flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => abrirEdicao(lancamento)}>
            {texto}
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-3">{texto}</span>
        )}
        {podeEditar && t.acao?.tipo === "espera" && <BotaoBaixa t={t.acao.t} />}
        {podeEditar && t.acao && t.acao.tipo !== "espera" && (
          <button
            type="button"
            className="btn btn-secundario btn-sm botao-baixa"
            disabled={pendente}
            aria-label={`${verbo(t)}: ${t.descricao}`}
            onClick={() => (t.acao?.tipo === "baixa" ? pagar(t.acao.t) : t.acao?.tipo === "lancar" && lancar(t.acao.id, t.data!))}
          >
            <Check className="size-4" aria-hidden /> <span>{verbo(t)}</span>
          </button>
        )}
      </li>
    );
  });
  const atalhos = [
    aprovar > 0 && (
      <LinhaAtalho key="aprovar" href={links.revisao}>
        {aprovar} {aprovar === 1 ? "lançamento espera" : "lançamentos esperam"} aprovação
      </LinhaAtalho>
    ),
    conferirBanco > 0 && (
      <LinhaAtalho key="banco" href="/conciliacao">
        {conferirBanco} {conferirBanco === 1 ? "movimentação do banco" : "movimentações do banco"} para conferir
      </LinhaAtalho>
    ),
    semCategoria > 0 && (
      <LinhaAtalho key="categoria" href={links.semCategoria}>
        {semCategoria} {semCategoria === 1 ? "gasto" : "gastos"} sem categoria
      </LinhaAtalho>
    ),
  ].filter(Boolean);
  // O que já venceu vem antes de tudo; depois, o que está parado esperando você; por fim, o que ainda vai vencer.
  const vencidas = tarefas.filter((t) => t.atrasada).length;
  const itens = [...linhas.slice(0, vencidas), ...atalhos, ...linhas.slice(vencidas)];
  const resto = itens.slice(VISIVEIS);

  return (
    <section className="painel" aria-labelledby="titulo-fazer">
      <h2 id="titulo-fazer" className="titulo-secao">
        {itens.length ? "O que fazer agora" : "Nada para fazer agora"}
      </h2>
      {itens.length === 0 ? (
        <p className="text-texto-2 mt-1 text-[15px]">
          Para ser lembrado do aluguel e da internet,{" "}
          <Link href="/ajustes#recorrencias" className="underline underline-offset-4">
            cadastre suas contas fixas
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-1">{itens.slice(0, VISIVEIS)}</ul>
      )}
      {(resto.length > 0 || tarefas.some((t) => t.acao?.tipo === "espera")) && (
        <details className="group">
          <summary className="text-marca flex min-h-11 w-fit cursor-pointer list-none items-center text-[15px] font-medium group-open:hidden hover:underline [&::-webkit-details-marker]:hidden">
            {resto.length ? `Ver mais ${resto.length}` : "Ver mais"}
          </summary>
          <ul>{resto}</ul>
          <div className="flex flex-wrap gap-x-5">
            <Link href={links.abertos} className="text-marca flex min-h-11 items-center text-[15px] font-medium hover:underline">
              Tudo em aberto
            </Link>
            {tarefas.some((t) => t.acao?.tipo === "espera") && (
              <Link href={links.espera} className="text-marca flex min-h-11 items-center text-[15px] font-medium hover:underline">
                Quem me deve
              </Link>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
