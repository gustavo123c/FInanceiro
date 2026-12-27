"use client";

import { useState } from "react";
import { Ban, Undo2 } from "lucide-react";
import { cancelarExtrato, reabrirItens, voltarSugestao } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import type { DadosConciliacao } from "@/lib/dados";
import { efeitoNaConta } from "@/lib/financas/conciliacao";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import type { ItemExtrato, TransacaoVista } from "@/lib/tipos-app";
import { PAGINA, VerMais } from "./PecasConciliacao";
import type { Rodar } from "./rodar";

// O fim da tela de conciliação, fechado por padrão: o que já foi decidido e dá para desfazer.
type Acoes = { ocupado: boolean; rodar: Rodar };

export function Recusadas({ lista, ocupado, rodar }: Acoes & { lista: { i: ItemExtrato; t: TransacaoVista }[] }) {
  const { podeEditar } = useApp();
  if (!lista.length) return null;
  return (
    <details className="dobra">
      <summary className="titulo-secao min-h-12 cursor-pointer py-3.5">Sugestões recusadas ({lista.length})</summary>
      <ul className="divide-borda border-borda divide-y border-t">
        {lista.map(({ i, t }) => (
          <li key={`${i.id}|${t.id}`} className="flex items-center gap-3 py-2.5 text-[13.5px]">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{i.descricao}</span>
              <span className="text-texto-3 block truncate text-[12.5px]">não é “{t.descricao}”</span>
            </span>
            <ValorLiquido centavos={i.valorCentavos} className="shrink-0" />
            {podeEditar && (
              <button type="button" className="btn btn-fantasma btn-sm" disabled={ocupado} onClick={() => rodar(() => voltarSugestao(i.id, t.id))}>
                <Undo2 className="size-4" aria-hidden /> Desfazer
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Conferidos({ itens, contaId, ocupado, rodar }: Acoes & { itens: DadosConciliacao["conferidos"]; contaId: string }) {
  const { podeEditar } = useApp();
  const [limite, setLimite] = useState(PAGINA);
  if (!itens.length) return null;
  return (
    <details className="dobra">
      <summary className="titulo-secao min-h-12 cursor-pointer py-3.5">
        Conferidos e ignorados ({itens.length === 200 ? "200 mais recentes" : itens.length})
      </summary>
      <ul className="divide-borda border-borda divide-y border-t">
        {itens.slice(0, limite).map((i) => {
          const mudou = i.transacao && (i.transacao.status !== "pago" || efeitoNaConta(i.transacao, contaId) !== i.valorCentavos);
          return (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-3 text-[14px]">
                  <span className="min-w-0 truncate">{i.transacao?.descricao ?? descricaoLimpa(i.descricao)}</span>
                  <ValorLiquido centavos={i.valorCentavos} className="shrink-0" />
                </p>
                <p className={`text-[12.5px] ${mudou ? "text-alerta" : "text-texto-3"}`}>
                  {dataCurta(i.data)}
                  {i.ignorado ? " · ignorado" : mudou ? " · o lançamento mudou depois de conferido" : ""}
                </p>
              </div>
              {podeEditar && (
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-11 shrink-0 md:size-9"
                  disabled={ocupado}
                  aria-label={`${i.ignorado ? "Deixar de ignorar" : "Separar do extrato"}: ${i.descricao}`}
                  data-dica={i.ignorado ? "Deixar de ignorar" : "Separar do extrato"}
                  onClick={() => rodar(() => reabrirItens([i.id]))}
                >
                  <Undo2 className="size-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <VerMais total={itens.length} limite={limite} onMais={() => setLimite(limite + PAGINA)} />
    </details>
  );
}

export function ExtratosImportados({ extratos, ocupado, rodar }: Acoes & { extratos: DadosConciliacao["extratos"] }) {
  const { podeEditar, toast } = useApp();
  const [removendo, setRemovendo] = useState<string | null>(null);
  if (!extratos.length) return null;
  return (
    <details className="dobra">
      <summary className="titulo-secao min-h-12 cursor-pointer py-3.5">Extratos importados ({extratos.length})</summary>
      <ul className="divide-borda border-borda divide-y border-t">
        {extratos.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <div className="min-w-0 flex-1 basis-56">
              <p className="truncate text-[14px]">{e.nomeArquivo}</p>
              <p className="text-texto-3 text-[12.5px]">
                {formatarData(e.inicio)} a {formatarData(e.fim)}
                {e.contaBanco ? ` · ${e.contaBanco}` : ""}
              </p>
            </div>
            {podeEditar &&
              (removendo === e.id ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span>Cancelar este extrato? Os itens dele saem daqui e os lançamentos continuam.</span>
                  <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setRemovendo(null)}>
                    Voltar
                  </button>
                  <button
                    type="button"
                    className="btn btn-perigo btn-sm"
                    disabled={ocupado}
                    onClick={() =>
                      rodar(
                        () => cancelarExtrato(e.id),
                        () => {
                          setRemovendo(null);
                          toast({ mensagem: "Extrato cancelado" });
                        },
                      )
                    }
                  >
                    Cancelar extrato
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-11 md:size-9"
                  aria-label={`Cancelar ${e.nomeArquivo}`}
                  data-dica="Cancelar extrato"
                  onClick={() => setRemovendo(e.id)}
                >
                  <Ban className="size-4" />
                </button>
              ))}
          </li>
        ))}
      </ul>
    </details>
  );
}
