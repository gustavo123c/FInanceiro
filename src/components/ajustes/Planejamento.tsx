"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Sparkles, Trash2 } from "lucide-react";
import { alternarRecorrencia, excluirMeta, excluirRecorrencia, salvarMeta, salvarRecorrencia } from "@/app/acoes-ajustes";
import { lancarRecorrencia } from "@/app/acoes-baixa";
import type { RecorrenciaDetectada } from "@/lib/financas/analise";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { hojeISO } from "@/lib/financas/datas";
import { deslocarMes, diasNoMes, rotuloDiaLongo } from "@/lib/financas/periodo";
import { Folha } from "@/components/ui/Folha";
import { CampoValor } from "@/components/app/CamposLancamento";
import { useApp } from "@/components/app/contexto";
import { Secao, useAcao } from "./comum";

const FREQ = { semanal: "Toda semana", mensal: "Todo mês", anual: "Todo ano" } as const;
const TIPO_REC = { saida: "Gasto", entrada: "Entrada", investimento: "Investimento" } as const;

export interface RecorrenciaAjustes {
  id: string;
  descricao: string;
  tipo: "entrada" | "saida" | "investimento" | "transferencia";
  valorCentavos: number;
  frequencia: keyof typeof FREQ;
  proximaData: string;
  ativa: boolean;
}

/** Próxima data com aquele dia do mês, a partir de hoje. */
function proximoDia(dia: number, hoje: string) {
  const noMes = (m: string) => `${m}-${String(Math.min(dia, diasNoMes(m))).padStart(2, "0")}`;
  const este = noMes(hoje.slice(0, 7));
  return este >= hoje ? este : noMes(deslocarMes(hoje.slice(0, 7), 1));
}

type NovaRec = {
  descricao: string;
  tipo: "saida" | "entrada" | "investimento";
  valorCentavos: number;
  categoriaId: string | null;
  frequencia: keyof typeof FREQ;
  proximaData: string;
};

export function SecaoRecorrencias({ recorrencias, detectadas }: { recorrencias: RecorrenciaAjustes[]; detectadas: RecorrenciaDetectada[] }) {
  const { dados } = useApp();
  const hoje = hojeISO();
  const [nova, setNova] = useState<NovaRec | null>(null);
  const { pendente, rodar } = useAcao();
  const vazia = (): NovaRec => ({ descricao: "", tipo: "saida", valorCentavos: 0, categoriaId: null, frequencia: "mensal", proximaData: hoje });

  return (
    <Secao
      id="recorrencias"
      titulo="Recorrências"
      descricao="Contas fixas como aluguel e assinaturas. Elas aparecem em “O que vence nos próximos dias” e você lança com um toque."
      acao={
        <button type="button" className="btn btn-secundario btn-sm" onClick={() => setNova(vazia())}>
          <Plus className="size-4" aria-hidden /> Nova recorrência
        </button>
      }
    >
      {detectadas.length > 0 && (
        <div className="bg-marca-suave mb-4 rounded-xl p-4">
          <p className="mb-2 flex items-center gap-2 text-[14px] font-medium">
            <Sparkles className="text-marca size-4" aria-hidden /> Encontramos{" "}
            {detectadas.length === 1 ? "um lançamento que se repete" : "lançamentos que se repetem"}
          </p>
          <ul className="space-y-1">
            {detectadas.slice(0, 5).map((d) => (
              <li key={`${d.descricao}-${d.valorCentavos}`} className="flex flex-wrap items-center gap-3 text-[14px]">
                <span className="min-w-0 flex-1 truncate">
                  {d.descricao} · <span className="valor">{formatarBRL(d.valorCentavos)}</span>
                  <span className="text-texto-2">
                    {" "}
                    · por volta do dia {d.dia}, em {d.meses} meses
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-secundario btn-sm"
                  disabled={pendente}
                  onClick={() =>
                    rodar(
                      () =>
                        salvarRecorrencia({
                          descricao: d.descricao,
                          tipo: d.tipo === "transferencia" ? "saida" : d.tipo,
                          valorCentavos: d.valorCentavos,
                          categoriaId: null,
                          frequencia: "mensal",
                          proximaData: proximoDia(d.dia, hoje),
                        }),
                      `${d.descricao} virou recorrência`,
                    )
                  }
                >
                  Cadastrar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {recorrencias.length === 0 ? (
        <p className="text-texto-2 text-[14px]">Nenhuma recorrência cadastrada.</p>
      ) : (
        <ul className="-mx-2">
          {recorrencias.map((r) => (
            <li key={r.id} className={`hover:bg-superficie-2 flex flex-wrap items-center gap-3 rounded-lg px-2 py-2 ${r.ativa ? "" : "opacity-60"}`}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{r.descricao}</span>
                <span className="text-texto-3 block text-[12px]">
                  {FREQ[r.frequencia]} · {r.ativa ? `próxima: ${rotuloDiaLongo(r.proximaData, hoje).toLowerCase()}` : "pausada"}
                </span>
              </span>
              <span className={`valor text-[14px] font-medium ${r.tipo === "entrada" ? "text-entrada" : ""}`}>
                {formatarBRL(r.tipo === "entrada" ? r.valorCentavos : -r.valorCentavos)}
              </span>
              <div className="flex items-center">
                {r.ativa && (
                  <button
                    type="button"
                    className="btn btn-fantasma btn-sm"
                    disabled={pendente}
                    onClick={() => rodar(() => lancarRecorrencia(r.id, r.proximaData), `${r.descricao} lançado`)}
                  >
                    Lançar agora
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-fantasma btn-sm"
                  disabled={pendente}
                  onClick={() => rodar(() => alternarRecorrencia(r.id, !r.ativa), r.ativa ? "Recorrência pausada" : "Recorrência reativada")}
                >
                  {r.ativa ? "Pausar" : "Reativar"}
                </button>
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-8"
                  aria-label={`Excluir ${r.descricao}`}
                  data-dica="Excluir"
                  disabled={pendente}
                  onClick={() => {
                    if (confirm(`Excluir a recorrência “${r.descricao}”? O que já foi lançado continua.`))
                      rodar(() => excluirRecorrencia(r.id), "Recorrência excluída");
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Folha
        aberta={!!nova}
        onFechar={() => setNova(null)}
        titulo="Nova recorrência"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setNova(null)}>
              Cancelar
            </button>
            <button type="submit" form="form-rec" className="btn btn-primario" disabled={pendente}>
              Salvar
            </button>
          </div>
        }
      >
        {nova && (
          <form
            id="form-rec"
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => salvarRecorrencia(nova),
                "Recorrência criada",
                () => setNova(null),
              );
            }}
          >
            <div className="flex gap-2">
              {(Object.keys(TIPO_REC) as (keyof typeof TIPO_REC)[]).map((t) => (
                <button key={t} type="button" className="chip" aria-pressed={nova.tipo === t} onClick={() => setNova({ ...nova, tipo: t })}>
                  {TIPO_REC[t]}
                </button>
              ))}
            </div>
            <CampoValor valor={nova.valorCentavos} onValor={(valorCentavos) => setNova({ ...nova, valorCentavos })} autoFoco />
            <label className="block">
              <span className="rotulo">Descrição</span>
              <input
                className="campo mt-1"
                value={nova.descricao}
                maxLength={120}
                placeholder="Ex.: Aluguel"
                onChange={(e) => setNova({ ...nova, descricao: e.target.value })}
                required
              />
            </label>
            {nova.tipo === "saida" && (
              <label className="block">
                <span className="rotulo">Categoria</span>
                <select className="campo mt-1" value={nova.categoriaId ?? ""} onChange={(e) => setNova({ ...nova, categoriaId: e.target.value || null })}>
                  <option value="">Sem categoria</option>
                  {dados.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="rotulo">Repete</span>
                <select className="campo mt-1" value={nova.frequencia} onChange={(e) => setNova({ ...nova, frequencia: e.target.value as keyof typeof FREQ })}>
                  {Object.entries(FREQ).map(([v, r]) => (
                    <option key={v} value={v}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="rotulo">Próxima vez</span>
                <input
                  type="date"
                  className="campo mt-1"
                  value={nova.proximaData}
                  onChange={(e) => setNova({ ...nova, proximaData: e.target.value })}
                  required
                />
              </label>
            </div>
          </form>
        )}
      </Folha>
    </Secao>
  );
}

// ---------------------------------------------------------------- metas
export interface MetaAjustes {
  id: string;
  nome: string;
  tipo: "limite_categoria" | "guardar" | "investir";
  valorCentavos: number;
  atual: number; // progresso no mês selecionado
  prazo: string | null;
}

const TIPO_META = { limite_categoria: "Limite de gasto numa categoria", guardar: "Guardar por mês", investir: "Investir por mês" } as const;

type NovaMeta = { nome: string; tipo: keyof typeof TIPO_META; categoriaId: string | null; valorCentavos: number; prazo: string | null };

export function SecaoMetas({ metas, rotuloMes }: { metas: MetaAjustes[]; rotuloMes: string }) {
  const { dados } = useApp();
  const [nova, setNova] = useState<NovaMeta | null>(null);
  const { pendente, rodar } = useAcao();
  return (
    <Secao
      id="metas"
      titulo="Metas"
      descricao={`Progresso em ${rotuloMes.toLowerCase()}.`}
      acao={
        <button
          type="button"
          className="btn btn-secundario btn-sm"
          onClick={() => setNova({ nome: "", tipo: "limite_categoria", categoriaId: null, valorCentavos: 0, prazo: null })}
        >
          <Plus className="size-4" aria-hidden /> Nova meta
        </button>
      }
    >
      {metas.length === 0 ? (
        <p className="text-texto-2 text-[14px]">Nenhuma meta. Exemplo: “gastar no máximo R$ 400 com Lazer” ou “guardar R$ 500 por mês”.</p>
      ) : (
        <ul className="space-y-4">
          {metas.map((m) => {
            const f = m.valorCentavos > 0 ? m.atual / m.valorCentavos : 0;
            const limite = m.tipo === "limite_categoria";
            const estourou = limite && f > 1;
            const atingiu = !limite && f >= 1;
            const cor = estourou ? "var(--alerta)" : limite ? "var(--serie-gasto)" : "var(--entrada)";
            return (
              <li key={m.id}>
                <div className="mb-1.5 flex items-center gap-2 text-[14px]">
                  <span className="min-w-0 flex-1 truncate font-medium">{m.nome}</span>
                  <span className="valor text-texto-2">
                    <span className="text-texto">{formatarBRL(Math.max(0, m.atual))}</span> de {formatarBRL(m.valorCentavos)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-8"
                    aria-label={`Excluir meta ${m.nome}`}
                    data-dica="Excluir"
                    disabled={pendente}
                    onClick={() => {
                      if (confirm(`Excluir a meta “${m.nome}”?`)) rodar(() => excluirMeta(m.id), "Meta excluída");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div
                  className="bg-superficie-2 h-2 rounded-full"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(1, Math.max(0, f)) * 100)}
                  aria-label={m.nome}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, f * 100))}%`, background: cor }}
                  />
                </div>
                <p className="text-texto-3 mt-1 flex items-center gap-1 text-[12px]">
                  {estourou ? (
                    <>
                      <AlertTriangle className="text-alerta size-3.5" aria-hidden />{" "}
                      <span className="text-alerta">Passou {formatarBRL(m.atual - m.valorCentavos)} do limite</span>
                    </>
                  ) : atingiu ? (
                    <>
                      <CheckCircle2 className="text-entrada size-3.5" aria-hidden /> Meta atingida
                    </>
                  ) : limite ? (
                    <>Restam {formatarBRL(m.valorCentavos - m.atual)}</>
                  ) : (
                    <>Faltam {formatarBRL(m.valorCentavos - Math.max(0, m.atual))}</>
                  )}
                  {m.prazo && <> · até {m.prazo.split("-").reverse().join("/")}</>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <Folha
        aberta={!!nova}
        onFechar={() => setNova(null)}
        titulo="Nova meta"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setNova(null)}>
              Cancelar
            </button>
            <button type="submit" form="form-meta" className="btn btn-primario" disabled={pendente}>
              Salvar
            </button>
          </div>
        }
      >
        {nova && (
          <form
            id="form-meta"
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              const cat = dados.categorias.find((c) => c.id === nova.categoriaId);
              const nome = nova.nome.trim() || (nova.tipo === "limite_categoria" ? `Limite de ${cat?.nome ?? "categoria"}` : TIPO_META[nova.tipo]);
              rodar(
                () => salvarMeta({ ...nova, nome }),
                "Meta criada",
                () => setNova(null),
              );
            }}
          >
            <label className="block">
              <span className="rotulo">Tipo</span>
              <select className="campo mt-1" value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value as keyof typeof TIPO_META })}>
                {Object.entries(TIPO_META).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            {nova.tipo === "limite_categoria" && (
              <label className="block">
                <span className="rotulo">Categoria</span>
                <select
                  className="campo mt-1"
                  value={nova.categoriaId ?? ""}
                  onChange={(e) => setNova({ ...nova, categoriaId: e.target.value || null })}
                  required
                >
                  <option value="">Escolha</option>
                  {dados.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <CampoValor valor={nova.valorCentavos} onValor={(valorCentavos) => setNova({ ...nova, valorCentavos })} />
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="rotulo">
                  Nome <span className="text-texto-3 font-normal">(opcional)</span>
                </span>
                <input className="campo mt-1" value={nova.nome} maxLength={60} onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
              </label>
              <label className="block">
                <span className="rotulo">
                  Prazo <span className="text-texto-3 font-normal">(opcional)</span>
                </span>
                <input type="date" className="campo mt-1" value={nova.prazo ?? ""} onChange={(e) => setNova({ ...nova, prazo: e.target.value || null })} />
              </label>
            </div>
          </form>
        )}
      </Folha>
    </Secao>
  );
}
