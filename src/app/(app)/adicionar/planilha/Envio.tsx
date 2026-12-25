"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Undo2 } from "lucide-react";
import { desfazerImportacao, importarLote, type ItemParaSalvar } from "@/app/acoes-importacao";
import { semQueda } from "@/lib/acao-cliente";
import { emLotes, enviarLotes, TAMANHO_LOTE, type Lote } from "@/lib/importar-lotes";
import { numero } from "./arquivo";

/** Importação em andamento, parada no meio ou terminada. */
interface Envio {
  importacaoId: string;
  nomeArquivo: string;
  totalLido: number;
  total: number;
  lotes: Lote<ItemParaSalvar>[];
  prontos: number;
  situacao: "enviando" | "parou" | "concluido" | "desfazendo";
}

/** Salva a planilha em lotes: mostra o andamento, continua depois de uma queda e desfaz tudo. */
export function useEnvio({ onErro: setErro, onConcluir }: { onErro: (erro: string | null) => void; onConcluir: () => void }) {
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [, iniciar] = useTransition();
  const ocupado = envio?.situacao === "enviando" || envio?.situacao === "desfazendo";

  // Fechar a aba no meio deixaria parte da planilha de fora: o navegador pergunta antes.
  useEffect(() => {
    if (!ocupado) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [ocupado]);

  /** Envia do lote `inicio` em diante. O mesmo caminho serve para começar e para continuar depois de uma queda. */
  function enviar(e: Envio) {
    setErro(null);
    setEnvio({ ...e, situacao: "enviando" });
    iniciar(async () => {
      const r = await enviarLotes(e.lotes, {
        inicio: e.prontos,
        enviar: (lote, posicao) =>
          importarLote({ importacaoId: e.importacaoId, loteId: lote.id, ...posicao, nomeArquivo: e.nomeArquivo, totalLido: e.totalLido, itens: lote.itens }),
        aoAvancar: (prontos) => setEnvio((x) => x && { ...x, prontos }),
      });
      if (r.ok) {
        setEnvio({ ...e, prontos: e.lotes.length, situacao: "concluido" });
        onConcluir();
        return;
      }
      setErro(r.erro);
      setEnvio({ ...e, prontos: r.proximo, situacao: "parou" });
    });
  }

  const comecar = (itens: ItemParaSalvar[], nomeArquivo: string, totalLido: number) =>
    enviar({
      importacaoId: crypto.randomUUID(),
      nomeArquivo: nomeArquivo.slice(0, 200),
      totalLido,
      total: itens.length,
      lotes: emLotes(itens),
      prontos: 0,
      situacao: "enviando",
    });

  function desfazer(e: Envio) {
    setErro(null);
    setEnvio({ ...e, situacao: "desfazendo" });
    iniciar(async () => {
      for (;;) {
        const r = await semQueda(() => desfazerImportacao(e.importacaoId));
        if (!r.ok) {
          setErro(r.erro);
          return setEnvio(e);
        }
        if (!r.faltam) return setEnvio(null);
      }
    });
  }

  return { envio, comecar, enviar, desfazer, fechar: () => setEnvio(null) };
}

/** Salvando, parada no meio ou terminada. */
export function TelaEnvio({
  envio,
  erro,
  onEnviar: enviar,
  onDesfazer: desfazer,
}: {
  envio: Envio;
  erro: string | null;
  onEnviar: (e: Envio) => void;
  onDesfazer: (e: Envio) => void;
}) {
  const salvos = Math.min(envio.prontos * TAMANHO_LOTE, envio.total);
  const { situacao } = envio;
  const ocupado = situacao === "enviando" || situacao === "desfazendo";
  return (
    <section aria-label="Importação" className="solta space-y-4 pt-5">
      <div aria-live="polite">
        <p className="titulo-secao flex items-center gap-2">
          {situacao === "concluido" && <CheckCircle2 className="text-entrada size-5 shrink-0" aria-hidden />}
          {situacao === "parou" && <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />}
          {situacao === "enviando" && "Salvando os lançamentos"}
          {situacao === "desfazendo" && "Desfazendo a importação"}
          {situacao === "parou" && "A importação parou no meio"}
          {situacao === "concluido" && `${numero.format(envio.total)} ${envio.total === 1 ? "lançamento importado" : "lançamentos importados"}`}
        </p>
        {situacao !== "concluido" && (
          <p className="text-texto-2 valor mt-1 text-[14px]">
            {numero.format(salvos)} de {numero.format(envio.total)} salvos
            {situacao === "enviando" && ". Deixe esta tela aberta."}
          </p>
        )}
      </div>
      {situacao !== "concluido" && <progress className="medidor-envio" max={envio.lotes.length} value={envio.prontos} aria-label="Lançamentos salvos" />}
      {erro && (
        <p role="alert" className="text-perigo text-[14px]">
          {erro}
        </p>
      )}
      {!ocupado && (
        <div className="flex flex-wrap gap-2">
          {situacao === "parou" ? (
            <button type="button" className="btn btn-primario" onClick={() => enviar(envio)}>
              {envio.prontos ? "Continuar de onde parou" : "Tentar de novo"}
            </button>
          ) : (
            <Link href="/transacoes" className="btn btn-primario">
              Ver lançamentos
            </Link>
          )}
          {situacao === "parou" && envio.prontos === 0 ? (
            // Desfazer antes de voltar: a resposta pode ter se perdido com o lote já salvo.
            <button type="button" className="btn btn-secundario" onClick={() => desfazer(envio)}>
              Voltar à revisão
            </button>
          ) : (
            <button type="button" className="btn btn-secundario" onClick={() => desfazer(envio)}>
              <Undo2 className="size-4" aria-hidden /> Desfazer importação
            </button>
          )}
        </div>
      )}
    </section>
  );
}
