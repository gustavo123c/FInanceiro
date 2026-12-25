"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { DadosApp, Prioridade, StatusLancamento, TransacaoVista } from "@/lib/tipos-app";
import { FORMAS_PAGAMENTO, type FormaPagamento, type TipoMovimento } from "@/lib/financas/tipos";
import type { DadosLancamento } from "@/lib/acoes-comum";
import { somarDias } from "@/lib/financas/datas";
import { CATEGORIA_CARTAO } from "@/lib/financas/categorias";
import { IconeCategoria } from "@/components/Icone";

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
}

export const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "Gasto" },
  { valor: "entrada", rotulo: "Entrada" },
  { valor: "transferencia", rotulo: "Transferência" },
  { valor: "investimento", rotulo: "Investimento" },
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
    ehPagamentoFatura: e.tipo === "saida" && cat?.nome === CATEGORIA_CARTAO,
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
  antes === tipo ? {} : { tipo, categoriaId: null, categoriaManual: false };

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
  return (
    <div role="tablist" aria-label="Tipo de lançamento" className="bg-superficie-2 grid grid-cols-4 gap-1 rounded-[10px] p-1">
      {TIPOS.map((t) => (
        <button
          key={t.valor}
          type="button"
          role="tab"
          aria-selected={tipo === t.valor}
          onClick={() => onTipo(t.valor)}
          className={`h-11 truncate rounded-lg px-1 text-[14px] font-medium transition-colors duration-150 md:h-9 md:text-[13px] ${
            tipo === t.valor ? "bg-superficie text-texto shadow-sm" : "text-texto-2 hover:text-texto"
          }`}
        >
          {t.rotulo}
        </button>
      ))}
    </div>
  );
}

export function CampoValor({ valor, onValor, autoFoco }: { valor: number; onValor: (c: number) => void; autoFoco?: boolean }) {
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
          autoFocus={autoFoco}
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

export function CamposLancamento({
  estado,
  mudar,
  dados,
  hoje,
  comNota,
}: {
  estado: EstadoLancamento;
  mudar: (p: Partial<EstadoLancamento>) => void;
  dados: DadosApp;
  hoje: string;
  comNota?: boolean;
}) {
  const [todasCats, setTodasCats] = useState(false);
  const ids = { desc: useId(), pessoa: useId(), conta: useId(), destino: useId(), data: useId(), nota: useId(), lista: useId() };
  const ontem = somarDias(hoje, -1);
  const cats = [...dados.categorias].sort((a, b) => b.usos - a.usos);
  const visiveis = todasCats ? cats : cats.slice(0, 8);
  // Categoria escolhida sempre aparece, mesmo fora das 8 mais usadas.
  if (!todasCats && estado.categoriaId && !visiveis.some((c) => c.id === estado.categoriaId)) {
    const c = cats.find((x) => x.id === estado.categoriaId);
    if (c) visiveis[visiveis.length - 1] = c;
  }
  const outraData = estado.data !== null && estado.data !== hoje && estado.data !== ontem;
  const naEspera = estado.data === null;

  return (
    <div className="space-y-5">
      {estado.tipo === "saida" && (
        <fieldset>
          <legend className="rotulo mb-2">Categoria</legend>
          <div className="grid grid-cols-4 gap-1.5">
            {visiveis.map((c) => {
              const sel = estado.categoriaId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => mudar({ categoriaId: sel ? null : c.id, categoriaManual: true })}
                  className={`toque flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-center text-[12.5px] leading-tight transition-colors duration-150 md:min-h-[72px] md:text-[12px] ${
                    sel ? "bg-marca-suave text-texto ring-marca ring-2" : "text-texto-2 hover:bg-superficie-2"
                  }`}
                >
                  <span
                    className="grid size-11 place-items-center rounded-full md:size-9"
                    style={{ background: `color-mix(in srgb, ${c.cor} 18%, transparent)`, color: c.cor }}
                  >
                    <IconeCategoria nome={c.icone} tipo="saida" className="size-[22px] md:size-[18px]" />
                  </span>
                  <span className="line-clamp-2">{c.nome}</span>
                </button>
              );
            })}
          </div>
          {cats.length > 8 && (
            <button type="button" onClick={() => setTodasCats(!todasCats)} className="btn btn-fantasma btn-sm mt-1">
              {todasCats ? "Mostrar menos" : `Ver todas (${cats.length})`}
              <ChevronDown className={`size-4 transition-transform ${todasCats ? "rotate-180" : ""}`} />
            </button>
          )}
        </fieldset>
      )}

      <div>
        <span className="rotulo">Data</span>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="chip" aria-pressed={estado.data === hoje} onClick={() => mudar({ data: hoje })}>
            Hoje
          </button>
          <button type="button" className="chip" aria-pressed={estado.data === ontem} onClick={() => mudar({ data: ontem })}>
            Ontem
          </button>
          <button type="button" className="chip" aria-pressed={naEspera} onClick={() => mudar({ data: null })}>
            Na espera
          </button>
          <label htmlFor={ids.data} className="sr-only">
            Outra data
          </label>
          {/* Setas de um dia: corrigir a data com um toque, sem abrir o calendário. */}
          <div className="flex items-center">
            <button
              type="button"
              className="btn btn-fantasma btn-icone"
              aria-label="Dia anterior"
              onClick={() => mudar({ data: somarDias(estado.data ?? hoje, -1) })}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <input
              id={ids.data}
              type="date"
              value={estado.data ?? ""}
              onChange={(e) => mudar({ data: e.target.value || null })}
              className="chip tabular cursor-pointer bg-transparent"
              data-ativo={outraData}
            />
            <button
              type="button"
              className="btn btn-fantasma btn-icone"
              aria-label="Dia seguinte"
              onClick={() => mudar({ data: somarDias(estado.data ?? hoje, 1) })}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
        {naEspera && (
          <p className="text-texto-2 mt-2 text-[13px]">
            Sem data certa, como alguém que te deve. Fica fora dos totais até você marcar que {estado.tipo === "entrada" ? "recebeu" : "pagou"}.
          </p>
        )}
      </div>

      <div className={`grid gap-4 ${estado.tipo === "transferencia" ? "grid-cols-2" : "sm:grid-cols-2"}`}>
        {estado.tipo !== "transferencia" && (
          <div>
            <label htmlFor={ids.pessoa} className="rotulo">
              {estado.tipo === "entrada" ? "Recebido de" : "Pessoa"} <span className="text-texto-3 font-normal">(opcional)</span>
            </label>
            <input
              id={ids.pessoa}
              list={ids.lista}
              value={estado.pessoa}
              onChange={(e) => mudar({ pessoa: e.target.value })}
              className="campo mt-1"
              placeholder="Ex.: Caio"
              autoComplete="off"
            />
            <datalist id={ids.lista}>
              {dados.pessoas.map((p) => (
                <option key={p.id} value={p.nome} />
              ))}
            </datalist>
          </div>
        )}
        <div>
          <label htmlFor={ids.conta} className="rotulo">
            {estado.tipo === "transferencia" ? "De" : "Conta"}
          </label>
          <select
            id={ids.conta}
            value={estado.contaId ?? ""}
            onChange={(e) => mudar(aoTrocarConta(estado, e.target.value || null, dados.contas))}
            className="campo mt-1"
          >
            {dados.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        {estado.tipo === "transferencia" && (
          <div>
            <label htmlFor={ids.destino} className="rotulo">
              Para
            </label>
            <select
              id={ids.destino}
              value={estado.contaDestinoId ?? ""}
              onChange={(e) => mudar({ contaDestinoId: e.target.value || null })}
              className="campo mt-1"
            >
              <option value="">Escolha a conta</option>
              {dados.contas
                .filter((c) => c.id !== estado.contaId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      {estado.tipo !== "transferencia" && (
        <fieldset>
          <legend className="rotulo">
            Forma de pagamento <span className="text-texto-3 font-normal">(opcional)</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.entries(FORMAS_PAGAMENTO) as [FormaPagamento, string][]).map(([forma, rotulo]) => {
              const sel = estado.formaPagamento === forma;
              return (
                <button key={forma} type="button" className="chip" aria-pressed={sel} onClick={() => mudar({ formaPagamento: sel ? null : forma })}>
                  {rotulo}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor={ids.desc} className="rotulo">
          Descrição <span className="text-texto-3 font-normal">(opcional)</span>
        </label>
        <input
          id={ids.desc}
          value={estado.descricao}
          onChange={(e) => mudar({ descricao: e.target.value })}
          className="campo mt-1"
          placeholder="Ex.: Uber para o trabalho"
          maxLength={120}
          autoComplete="off"
        />
      </div>

      {comNota && (
        <div>
          <label htmlFor={ids.nota} className="rotulo">
            Nota <span className="text-texto-3 font-normal">(opcional)</span>
          </label>
          <textarea
            id={ids.nota}
            rows={3}
            value={estado.observacao}
            onChange={(e) => mudar({ observacao: e.target.value })}
            className="campo mt-1 resize-none"
            maxLength={500}
          />
        </div>
      )}
    </div>
  );
}
