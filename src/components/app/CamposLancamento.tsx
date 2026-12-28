"use client";

import { useId } from "react";
import type { DadosApp, Prioridade, StatusLancamento, TransacaoVista } from "@/lib/tipos-app";
import type { FormaPagamento, TipoMovimento } from "@/lib/financas/tipos";
import type { DadosLancamento } from "@/lib/acoes-comum";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import { CATEGORIA_CARTAO } from "@/lib/financas/categorias";

export interface EstadoLancamento {
  tipo: TipoMovimento;
  valorCentavos: number;
  data: string | null;
  descricao: string;
  categoriaId: string | null;
  categoriaManual: boolean;
  pessoa: string;
  contaId: string | null;
  contaDestinoId: string | null;
  observacao: string;
  status: StatusLancamento;
  prioridade: Prioridade;
  responsavelId: string | null;
  vencimento: string | null;
  centroCustoId: string | null;
  empreendimentoId: string | null;
  conferido: boolean;
  formaPagamento: FormaPagamento | null;
  /** É pagamento de fatura? null = decide pela categoria. Falso numa fatura: ela conta como gasto comum. */
  fatura: boolean | null;
}

export const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "Gasto" },
  { valor: "entrada", rotulo: "Entrada" },
  { valor: "transferencia", rotulo: "Transferir" },
  { valor: "investimento", rotulo: "Investir" },
];

export function estadoVazio(dados: DadosApp, tipo: TipoMovimento, hoje: string): EstadoLancamento {
  return {
    tipo,
    valorCentavos: 0,
    data: hoje,
    descricao: "",
    categoriaId: null,
    categoriaManual: false,
    pessoa: "",
    contaId: dados.contas[0]?.id ?? null,
    contaDestinoId: dados.contas[1]?.id ?? null,
    observacao: "",
    status: "pago",
    prioridade: "media",
    responsavelId: null,
    vencimento: null,
    centroCustoId: null,
    empreendimentoId: null,
    conferido: false,
    formaPagamento: null,
    fatura: null,
  };
}

export function estadoDe(t: TransacaoVista): EstadoLancamento {
  return {
    tipo: t.tipo,
    valorCentavos: t.valorCentavos,
    data: t.data,
    descricao: t.descricao,
    categoriaId: t.categoriaId,
    categoriaManual: true,
    pessoa: t.pessoa ?? "",
    contaId: t.contaId ?? null,
    contaDestinoId: t.contaDestinoId,
    observacao: t.observacao ?? "",
    status: t.status,
    prioridade: t.prioridade,
    responsavelId: t.responsavelId,
    vencimento: t.vencimento,
    centroCustoId: t.centroCustoId,
    empreendimentoId: t.empreendimentoId,
    conferido: t.conferido,
    formaPagamento: t.formaPagamento ?? null,
    fatura: t.ehPagamentoFatura || t.categoria === CATEGORIA_CARTAO ? !!t.ehPagamentoFatura : null,
  };
}

export function paraEnvio(e: EstadoLancamento, dados: DadosApp): DadosLancamento {
  const cat = dados.categorias.find((c) => c.id === e.categoriaId);
  return {
    tipo: e.tipo,
    valorCentavos: e.valorCentavos,
    data: e.data,
    descricao: e.descricao.trim(),
    categoriaId: e.tipo === "saida" || e.tipo === "entrada" ? e.categoriaId : null,
    pessoa: e.pessoa.trim() || null,
    contaId: e.contaId,
    contaDestinoId: e.tipo === "transferencia" ? e.contaDestinoId : null,
    observacao: e.observacao.trim() || null,
    ehPagamentoFatura: e.tipo === "saida" && (e.fatura ?? cat?.nome === CATEGORIA_CARTAO),
    status: e.status,
    prioridade: e.prioridade,
    responsavelId: e.responsavelId,
    vencimento: e.vencimento,
    centroCustoId: e.centroCustoId,
    empreendimentoId: e.empreendimentoId,
    conferido: e.conferido,
    formaPagamento: e.tipo === "transferencia" ? null : e.formaPagamento,
  };
}

const semPrefixo = (c: number) => {
  const reais = Math.floor(c / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${reais},${String(c % 100).padStart(2, "0")}`;
};

/** Trocar o tipo solta a categoria: a sugerida para um gasto não serve para uma entrada. */
export const aoTrocarTipo = (antes: TipoMovimento, tipo: TipoMovimento): Partial<EstadoLancamento> =>
  antes === tipo ? {} : { tipo, categoriaId: null, categoriaManual: false, fatura: null };

/** Compra no cartão é crédito: escolher a conta do cartão já marca a forma, e sair dela desmarca. */
export function aoTrocarConta(
  e: Pick<EstadoLancamento, "contaId" | "formaPagamento">,
  contaId: string | null,
  contas: DadosApp["contas"],
): Partial<EstadoLancamento> {
  const ehCartao = (id: string | null) => contas.find((c) => c.id === id)?.tipo === "cartao";
  if (ehCartao(contaId)) return { contaId, formaPagamento: e.formaPagamento ?? "credito" };
  return { contaId, formaPagamento: ehCartao(e.contaId) && e.formaPagamento === "credito" ? null : e.formaPagamento };
}

export function AbasTipo({ tipo, onTipo }: { tipo: TipoMovimento; onTipo: (t: TipoMovimento) => void }) {
  const { caixa, indicador } = useIndicadorDeslizante<HTMLDivElement>(tipo, true, '[aria-selected="true"]');
  return (
    <div ref={caixa} role="tablist" aria-label="Tipo de lançamento" className="bg-superficie-2 relative grid grid-cols-4 gap-1 rounded-[10px] p-1">
      <span ref={indicador} className="indicador-deslizante indicador-pilula" aria-hidden />
      {TIPOS.map((t) => (
        <button
          key={t.valor}
          type="button"
          role="tab"
          aria-selected={tipo === t.valor}
          onClick={() => onTipo(t.valor)}
          className={`relative h-11 truncate rounded-lg px-1 text-[14px] font-medium md:h-9 md:text-[13px] ${
            tipo === t.valor ? "text-texto" : "text-texto-2 hover:text-texto"
          }`}
        >
          {t.rotulo}
        </button>
      ))}
    </div>
  );
}

export function CampoValor({
  valor,
  onValor,
  autoFoco,
  ref,
}: {
  valor: number;
  onValor: (c: number) => void;
  autoFoco?: boolean;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="rotulo">
        Valor
      </label>
      <div className="border-borda-forte focus-within:border-marca mt-1 flex items-baseline gap-2 border-b-2 pb-1">
        <span className="text-texto-3 text-2xl font-medium">R$</span>
        <input
          id={id}
          ref={ref}
          autoFocus={autoFoco}
          data-foco={autoFoco || undefined}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0,00"
          value={valor ? semPrefixo(valor) : ""}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11);
            onValor(Number(d || 0));
          }}
          className="valor placeholder:text-texto-3 w-full min-w-0 bg-transparent text-[44px] leading-tight font-semibold tracking-tight outline-none"
          style={{ fontSize: 44 }}
        />
      </div>
    </div>
  );
}
