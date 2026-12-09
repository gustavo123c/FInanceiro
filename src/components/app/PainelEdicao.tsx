"use client";

import { useState, useTransition } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { aplicarCategoriaSemelhantes, atualizarLancamento, contarSemelhantes } from "@/app/acoes";
import { hojeISO } from "@/lib/financas/datas";
import type { TransacaoVista } from "@/lib/tipos-app";
import { AbasTipo, CampoValor, CamposLancamento, estadoDe, paraEnvio, type EstadoLancamento } from "./CamposLancamento";
import { useApp } from "./contexto";

const ORIGEM: Record<string, string> = {
  manual: "Digitado por você",
  planilha: "Importado de planilha",
  extrato: "Importado de extrato",
  print: "Lido de um print",
  recorrencia: "Lançado de uma recorrência",
};

export function PainelEdicao({ transacao, onFechar }: { transacao: TransacaoVista | null; onFechar: () => void }) {
  const { dados, toast, excluir, duplicar } = useApp();
  const [estado, setEstado] = useState<EstadoLancamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  // Recarrega o formulário quando outra transação é aberta (ajuste durante a renderização).
  const [aberta, setAberta] = useState<TransacaoVista | null>(null);
  if (aberta !== transacao) {
    setAberta(transacao);
    setEstado(transacao ? estadoDe(transacao) : null);
    setErro(null);
  }

  const t = transacao;

  function salvar() {
    if (!t || !estado) return;
    if (estado.valorCentavos <= 0) return setErro("Digite o valor.");
    const envio = paraEnvio(estado, dados);
    const mudouCategoria = envio.tipo === "saida" && envio.categoriaId && envio.categoriaId !== t.categoriaId;
    iniciar(async () => {
      const r = await atualizarLancamento(t.id, envio);
      if (!r.ok) return setErro("erro" in r ? r.erro : "Não foi possível salvar.");
      onFechar();
      toast({
        mensagem: "Alterações salvas",
        acao: { rotulo: "Desfazer", executar: async () => void (await atualizarLancamento(t.id, r.anterior)) },
      });
      if (mudouCategoria) {
        const { total, descricao } = await contarSemelhantes(t.id, envio.categoriaId!);
        const nome = dados.categorias.find((c) => c.id === envio.categoriaId)?.nome;
        if (total > 0 && nome) {
          toast({
            mensagem:
              total === 1 ? `Aplicar “${nome}” à outra transação de “${descricao}”?` : `Aplicar “${nome}” às outras ${total} transações de “${descricao}”?`,
            duracao: 12000,
            acao: {
              rotulo: "Aplicar",
              executar: async () => {
                const a = await aplicarCategoriaSemelhantes(t.id, envio.categoriaId!);
                toast({ mensagem: `${a.alteradas} ${a.alteradas === 1 ? "transação atualizada" : "transações atualizadas"}. As próximas já virão certas.` });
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
      titulo="Editar lançamento"
      lado="lado"
      rodape={
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-fantasma btn-icone text-perigo"
            aria-label="Excluir"
            data-dica="Excluir"
            onClick={() => {
              if (!t) return;
              onFechar();
              void excluir([t.id]);
            }}
          >
            <Trash2 className="size-[18px]" />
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
          <div className="flex-1" />
          <button type="button" className="btn btn-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-editar" className="btn btn-primario min-w-24" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      }
    >
      {t && estado && (
        <form
          id="form-editar"
          className="space-y-5 px-5 pt-2 pb-6 md:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <AbasTipo tipo={estado.tipo} onTipo={(tipo) => setEstado({ ...estado, tipo })} />
          <CampoValor valor={estado.valorCentavos} onValor={(valorCentavos) => setEstado({ ...estado, valorCentavos })} />
          <CamposLancamento estado={estado} mudar={(p) => setEstado((e) => (e ? { ...e, ...p } : e))} dados={dados} hoje={hojeISO()} comNota />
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
