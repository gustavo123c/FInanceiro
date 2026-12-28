"use client";

import { useCallback, useId, useState, useTransition } from "react";
import { Ban, Copy, Split } from "lucide-react";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import { Folha } from "@/components/ui/Folha";
import { aplicarCategoriaSemelhantes, atualizarLancamento, contarSemelhantes } from "@/app/acoes-lancamentos";
import { hojeISO } from "@/lib/financas/datas";
import type { TransacaoVista } from "@/lib/tipos-app";
import { AbasTipo, aoTrocarTipo, CampoValor, estadoDe, paraEnvio, type EstadoLancamento } from "./CamposLancamento";
import { AnexosDoRegistro } from "./Anexos";
import { useApp } from "./contexto";
import { Atividade, CamposAgrupadores, CamposFluxo } from "./Fluxo";
import { EscolhaFatura } from "./EscolhaFatura";
import { FraseLancamento } from "./FraseLancamento";
import { SeloStatus } from "@/components/ui/Equipe";
import { semQueda } from "@/lib/acao-cliente";

const ORIGEM: Record<string, string> = {
  manual: "Digitado por você",
  planilha: "Importado de planilha",
  extrato: "Importado de extrato",
  print: "Lido de um print",
  recorrencia: "Lançado de uma recorrência",
  api: "Lançado por outro programa",
};

export function PainelEdicao({ transacao, onFechar }: { transacao: TransacaoVista | null; onFechar: () => void }) {
  const { dados, toast, cancelar, duplicar, podeEditar, abrirRacha } = useApp();
  const [aba, setAba] = useState<"detalhes" | "anexos" | "atividade">("detalhes");
  const [comentarios, setComentarios] = useState<number | null>(null);
  const contar = useCallback((n: number) => setComentarios(n), []);
  const [anexos, setAnexos] = useState<number | null>(null);
  const contarAnexos = useCallback((n: number) => setAnexos(n), []);
  const [estado, setEstado] = useState<EstadoLancamento | null>(null);
  // Outra categoria: a marca de fatura da anterior não vale mais.
  const mudar = (p: Partial<EstadoLancamento>) =>
    setEstado((e) => (e ? { ...e, ...(p.categoriaId !== undefined && p.categoriaId !== e.categoriaId && { fatura: null }), ...p } : e));
  const idDescricao = useId();
  const idNota = useId();
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  // Recarrega o formulário quando outra transação é aberta (ajuste durante a renderização).
  const [aberta, setAberta] = useState<TransacaoVista | null>(null);
  if (aberta !== transacao) {
    setAberta(transacao);
    setEstado(transacao ? estadoDe(transacao) : null);
    setErro(null);
    setAba("detalhes");
    setComentarios(null);
    setAnexos(transacao?.anexos ?? null);
  }

  const t = transacao;
  const { caixa: abas, indicador } = useIndicadorDeslizante<HTMLDivElement>(`${aba}-${t?.id}`, false, '[aria-selected="true"]');

  function salvar() {
    if (!t || !estado) return;
    if (estado.valorCentavos <= 0) return setErro("Digite o valor.");
    const envio = paraEnvio(estado, dados);
    const mudouCategoria = envio.tipo === "saida" && envio.categoriaId && envio.categoriaId !== t.categoriaId;
    iniciar(async () => {
      const r = await semQueda(() => atualizarLancamento(t.id, envio));
      if (!r.ok) return setErro("erro" in r ? r.erro : "Não foi possível salvar.");
      onFechar();
      toast({
        mensagem: "Alterações salvas",
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            const d = await semQueda(() => atualizarLancamento(t.id, r.anterior));
            if (!d.ok) toast({ mensagem: "Não foi possível desfazer. A alteração continua salva.", tipo: "erro" });
          },
        },
      });
      if (mudouCategoria) {
        // Só uma sugestão: se falhar, a edição já está salva.
        const { total, descricao } = await contarSemelhantes(t.id, envio.categoriaId!).catch(() => ({ total: 0, descricao: "" }));
        const nome = dados.categorias.find((c) => c.id === envio.categoriaId)?.nome;
        if (total > 0 && nome) {
          toast({
            mensagem:
              total === 1 ? `Aplicar “${nome}” à outra transação de “${descricao}”?` : `Aplicar “${nome}” às outras ${total} transações de “${descricao}”?`,
            duracao: 12000,
            acao: {
              rotulo: "Aplicar",
              executar: async () => {
                const a = await semQueda(() => aplicarCategoriaSemelhantes(t.id, envio.categoriaId!));
                if (!a.ok || !("alteradas" in a)) return toast({ mensagem: "Não foi possível mudar as outras transações.", tipo: "erro" });
                toast({
                  mensagem: `${a.alteradas} ${a.alteradas === 1 ? "transação atualizada" : "transações atualizadas"}.${a.regra ? " As próximas já virão certas." : ""}`,
                });
              },
            },
          });
        }
      }
    });
  }

  return (
    <Folha
      aberta={!!t}
      onFechar={onFechar}
      titulo={podeEditar ? "Editar lançamento" : "Lançamento"}
      lado="lado"
      rodape={
        aba !== "detalhes" || !podeEditar ? (
          <div className="flex justify-end">
            <button type="button" className="btn btn-secundario" onClick={onFechar}>
              Fechar
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-fantasma btn-icone text-perigo"
              aria-label="Cancelar lançamento"
              data-dica="Cancelar lançamento"
              disabled={t?.status === "cancelado"}
              onClick={() => {
                if (!t) return;
                onFechar();
                void cancelar([t.id]);
              }}
            >
              <Ban className="size-[18px]" />
            </button>
            <button
              type="button"
              className="btn btn-fantasma btn-icone"
              aria-label="Duplicar com data de hoje"
              data-dica="Duplicar"
              onClick={() => {
                if (!t) return;
                onFechar();
                void duplicar(t.id);
              }}
            >
              <Copy className="size-[18px]" />
            </button>
            {t?.tipo === "saida" && (
              <button
                type="button"
                className="btn btn-fantasma gap-1.5 px-2.5"
                data-dica="Dividir com outras pessoas"
                onClick={() => {
                  onFechar();
                  abrirRacha(t);
                }}
              >
                <Split className="size-[18px]" aria-hidden /> <span className="max-[399px]:sr-only">Rachar</span>
              </button>
            )}
            <div className="flex-1" />
            <button type="button" className="btn btn-secundario" onClick={onFechar}>
              Fechar
            </button>
            <button type="submit" form="form-editar" className="btn btn-primario min-w-24" disabled={salvando}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        )
      }
    >
      {t && estado && (
        <div
          className="border-borda bg-superficie sticky top-0 z-10 flex items-center gap-1 border-b px-5 md:px-6"
          role="tablist"
          aria-label="Seções do lançamento"
          ref={abas}
        >
          <span ref={indicador} className="indicador-deslizante indicador-linha" aria-hidden />
          {(
            [
              ["detalhes", "Detalhes"],
              ["anexos", "Anexos"],
              ["atividade", "Atividade"],
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
              className={`flex h-10 items-center gap-1.5 px-2 text-[13px] font-medium ${aba === id ? "text-texto" : "text-texto-2 hover:text-texto"}`}
            >
              {rotulo}
              {id === "atividade" && !!comentarios && <span className="valor bg-superficie-3 rounded px-1.5 text-[12px]">{comentarios}</span>}
              {id === "anexos" && !!anexos && <span className="valor bg-superficie-3 rounded px-1.5 text-[12px]">{anexos}</span>}
            </button>
          ))}
          <span className="ml-auto">
            <SeloStatus status={t.status} />
          </span>
        </div>
      )}
      {t && aba === "anexos" && (
        <div className="px-5 pt-4 pb-6 md:px-6">
          <AnexosDoRegistro key={t.id} tipo="transacao" id={t.id} onContagem={contarAnexos} />
        </div>
      )}
      {t && aba === "atividade" && (
        <div className="px-5 pt-4 pb-6 md:px-6">
          <Atividade key={t.id} transacaoId={t.id} onContagem={contar} />
        </div>
      )}
      {t && estado && aba === "detalhes" && (
        <form
          id="form-editar"
          className="space-y-5 px-5 pt-4 pb-6 md:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <fieldset disabled={!podeEditar} className="min-w-0 space-y-5 disabled:opacity-80">
            <AbasTipo tipo={estado.tipo} onTipo={(tipo) => mudar(aoTrocarTipo(estado.tipo, tipo))} />
            <CampoValor valor={estado.valorCentavos} onValor={(valorCentavos) => mudar({ valorCentavos })} />
            <div>
              <label htmlFor={idDescricao} className="rotulo">
                O que foi? <span className="text-texto-3 font-normal">(opcional)</span>
              </label>
              <input
                id={idDescricao}
                value={estado.descricao}
                onChange={(e) => mudar({ descricao: e.target.value })}
                className="campo mt-1"
                maxLength={120}
                autoComplete="off"
              />
            </div>
            <FraseLancamento estado={estado} mudar={mudar} dados={dados} hoje={hojeISO()} />
            <EscolhaFatura estado={estado} mudar={mudar} dados={dados} />
            <div>
              <label htmlFor={idNota} className="rotulo">
                Nota <span className="text-texto-3 font-normal">(opcional)</span>
              </label>
              <textarea
                id={idNota}
                rows={2}
                value={estado.observacao}
                onChange={(e) => mudar({ observacao: e.target.value })}
                className="campo mt-1 resize-none"
                maxLength={500}
              />
            </div>
            <CamposFluxo estado={estado} mudar={mudar} dados={dados} />
            <CamposAgrupadores estado={estado} mudar={mudar} dados={dados} semCategoria />
            <label className="border-borda flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 text-[14px]">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[var(--marca)]"
                checked={estado.conferido}
                onChange={(e) => setEstado({ ...estado, conferido: e.target.checked })}
              />
              <span>
                Conferido
                <span className="text-texto-3 block text-[12px]">Alguém olhou o comprovante e está certo. Mudar o valor ou a conta tira a marca.</span>
              </span>
            </label>
          </fieldset>
          {!podeEditar && <p className="text-texto-3 text-[12px]">Seu acesso é só de consulta.</p>}
          {erro && (
            <p role="alert" className="text-perigo text-sm">
              {erro}
            </p>
          )}
          <p className="text-texto-3 text-[12px]">
            {ORIGEM[t.origem] ?? "Lançamento"}
            {t.hora ? ` · ${t.hora}` : ""}
          </p>
        </form>
      )}
    </Folha>
  );
}
