"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, MessageSquare, Send, Trash2 } from "lucide-react";
import { atividadeDoLancamento, comentar, excluirComentario, type ItemAtividade } from "@/app/acoes-equipe";
import { ORDEM_PRIORIDADE, ORDEM_STATUS, PRIORIDADE, STATUS, nomeAgrupador } from "@/lib/atividade";
import { Avatar } from "@/components/ui/Equipe";
import type { DadosApp } from "@/lib/tipos-app";
import type { EstadoLancamento } from "./CamposLancamento";
import { useApp } from "./contexto";
import { semQueda } from "@/lib/acao-cliente";

const VERBOS: Record<ItemAtividade["tipo"], string> = {
  comentario: "comentou",
  criou: "criou o lançamento",
  alterou: "alterou",
  excluiu: "excluiu",
  anexou: "anexou",
  "removeu-anexo": "excluiu o anexo",
};

/** Campos do fluxo de equipe: status, prioridade, responsável e vencimento. */
export function CamposFluxo({ estado, mudar, dados }: { estado: EstadoLancamento; mudar: (p: Partial<EstadoLancamento>) => void; dados: DadosApp }) {
  const emAberto = estado.status !== "pago" && estado.status !== "cancelado";
  return (
    <div className="border-borda bg-superficie-2/40 grid grid-cols-2 gap-x-3 gap-y-3 rounded-lg border p-3">
      <label className="block space-y-1">
        <span className="rotulo">Status</span>
        <select className="campo h-11 md:h-9" value={estado.status} onChange={(e) => mudar({ status: e.target.value as EstadoLancamento["status"] })}>
          {ORDEM_STATUS.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].rotulo}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="rotulo">Prioridade</span>
        <select
          className="campo h-11 md:h-9"
          value={estado.prioridade}
          onChange={(e) => mudar({ prioridade: e.target.value as EstadoLancamento["prioridade"] })}
        >
          {ORDEM_PRIORIDADE.map((p) => (
            <option key={p} value={p}>
              {PRIORIDADE[p].rotulo}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="rotulo">Responsável</span>
        <select className="campo h-11 md:h-9" value={estado.responsavelId ?? ""} onChange={(e) => mudar({ responsavelId: e.target.value || null })}>
          <option value="">Ninguém</option>
          {dados.equipe.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
              {m.eu ? " (você)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="rotulo">Vencimento{emAberto ? "" : " (opcional)"}</span>
        <input type="date" className="campo h-11 md:h-9" value={estado.vencimento ?? ""} onChange={(e) => mudar({ vencimento: e.target.value || null })} />
      </label>
    </div>
  );
}

/** Empreendimento e centro de custo. Cada um só aparece se a empresa já cadastrou algum em Ajustes. */
export function CamposAgrupadores({
  estado,
  mudar,
  dados,
  semCategoria,
}: {
  estado: EstadoLancamento;
  mudar: (p: Partial<EstadoLancamento>) => void;
  dados: DadosApp;
  /** A categoria já está em outro lugar da janela. */
  semCategoria?: boolean;
}) {
  const campos = [
    ...(estado.tipo === "entrada" && !semCategoria
      ? [{ rotulo: "Categoria", campo: "categoriaId", lista: dados.categorias.map((c) => ({ ...c, codigo: null, arquivado: c.arquivada })) } as const]
      : []),
    { rotulo: "Empreendimento", campo: "empreendimentoId", lista: dados.empreendimentos },
    { rotulo: "Centro de custo", campo: "centroCustoId", lista: dados.centrosCusto },
  ] as const;
  // O arquivado só aparece no lançamento que já o usa.
  const visiveis = campos.map((c) => ({ ...c, opcoes: c.lista.filter((o) => !o.arquivado || o.id === estado[c.campo]) })).filter((c) => c.opcoes.length > 0);
  if (!visiveis.length) return null;
  return (
    <div className={`grid gap-3 ${visiveis.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {visiveis.map((c) => (
        <label key={c.campo} className="block min-w-0 space-y-1">
          <span className="rotulo">{c.rotulo}</span>
          <select className="campo h-11 md:h-9" value={estado[c.campo] ?? ""} onChange={(e) => mudar({ [c.campo]: e.target.value || null })}>
            <option value="">Nenhum</option>
            {c.opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {nomeAgrupador(o)}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

const relogio = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
function haQuanto(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const passos: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [3600, "minute"],
    [86400, "hour"],
    [604800, "day"],
    [2629800, "week"],
    [31557600, "month"],
  ];
  for (let i = 0; i < passos.length; i++) {
    if (Math.abs(s) < passos[i][0]) {
      const div = i === 0 ? 1 : passos[i - 1][0];
      return relogio.format(Math.round(s / div), passos[i][1]);
    }
  }
  return relogio.format(Math.round(s / 31557600), "year");
}

/** Linha do tempo do lançamento: comentários da equipe + cada alteração registrada na auditoria. */
export function Atividade({ transacaoId, onContagem }: { transacaoId: string; onContagem?: (n: number) => void }) {
  const { dados, membro, toast, podeEditar } = useApp();
  const [itens, setItens] = useState<ItemAtividade[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [texto, setTexto] = useState("");
  const [versao, setVersao] = useState(0);
  const [pendente, iniciar] = useTransition();
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    atividadeDoLancamento(transacaoId).then(
      (r) => {
        if (!vivo) return;
        setFalhou(false);
        setItens(r);
        onContagem?.(r.filter((i) => i.tipo === "comentario").length);
      },
      () => vivo && setFalhou(true),
    );
    return () => {
      vivo = false;
    };
  }, [transacaoId, versao, onContagem]);

  // Com chaves: em navegadores novos o scrollIntoView devolve uma Promise, e o React quebra se o efeito a devolver.
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "nearest" });
  }, [itens]);

  const nomeDe = (id: string | null) => membro(id)?.nome ?? (id ? "Ex-membro" : "Sistema");
  const traduzir = (coluna: string, v: string | null) => {
    if (!v) return "—";
    if (coluna === "responsavel_id") return membro(v)?.nome ?? "Ex-membro";
    if (coluna === "categoria_id") return dados.categorias.find((c) => c.id === v)?.nome ?? "outra categoria";
    if (coluna === "centro_custo_id") return dados.centrosCusto.find((c) => c.id === v)?.nome ?? "outro centro";
    if (coluna === "empreendimento_id") return dados.empreendimentos.find((c) => c.id === v)?.nome ?? "outro empreendimento";
    if (coluna === "conta_id" || coluna === "conta_destino_id") return dados.contas.find((c) => c.id === v)?.nome ?? "outra conta";
    if (coluna === "pessoa_id") return dados.pessoas.find((c) => c.id === v)?.nome ?? "outra pessoa";
    return v;
  };

  function enviar() {
    const t = texto.trim();
    if (!t) return;
    iniciar(async () => {
      const r = await semQueda(() => comentar(transacaoId, t));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      setTexto("");
      setVersao((v) => v + 1);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {falhou && (
        <div role="alert" className="bg-alerta-suave flex items-center gap-3 rounded-lg px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1">Não foi possível carregar a atividade.</span>
          <button type="button" className="btn btn-secundario btn-sm" onClick={() => setVersao((v) => v + 1)}>
            Tentar de novo
          </button>
        </div>
      )}
      {itens === null && falhou ? null : itens === null ? (
        <div className="space-y-3" aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3">
              <span className="esqueleto size-6 rounded-full" />
              <span className="esqueleto h-10 flex-1" />
            </div>
          ))}
        </div>
      ) : itens.length === 0 ? (
        <div className="vazio py-8">
          <span className="vazio-icone">
            <MessageSquare className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nenhuma atividade ainda</p>
          <p className="text-texto-2 text-[13px]">Comente para pedir um comprovante ou justificar uma aprovação.</p>
        </div>
      ) : (
        <ol className="relative space-y-4">
          <span aria-hidden className="bg-borda absolute top-3 bottom-3 left-[11px] w-px" />
          {itens.map((i) => (
            <li key={i.id} className="relative flex gap-3">
              <span className="bg-superficie relative rounded-full">
                <Avatar membro={i.autorId ? { id: i.autorId, nome: nomeDe(i.autorId) } : null} tamanho={23} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-[13px] leading-snug">
                  <span className="font-medium">{nomeDe(i.autorId)}</span>{" "}
                  <span className="text-texto-2">
                    {VERBOS[i.tipo]}
                    {(i.tipo === "anexou" || i.tipo === "removeu-anexo") && <span className="text-texto break-all"> {i.texto}</span>}
                  </span>{" "}
                  <time className="text-texto-3 text-[12px]" dateTime={i.quando} title={new Date(i.quando).toLocaleString("pt-BR")}>
                    {haQuanto(i.quando)}
                  </time>
                </p>
                {i.tipo === "comentario" && (
                  <div className="group bg-superficie-2 border-borda mt-1.5 rounded-lg border px-3 py-2 text-[13.5px] whitespace-pre-wrap">
                    {i.texto}
                    {podeEditar && (i.autorId === dados.perfil.id || dados.papel === "admin") && (
                      <button
                        type="button"
                        className="text-texto-3 hover:text-perigo float-right ml-2 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                        aria-label="Apagar comentário"
                        onClick={() =>
                          iniciar(async () => {
                            const r = await semQueda(() => excluirComentario(i.id));
                            if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
                            setVersao((v) => v + 1);
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                )}
                {i.mudancas && i.mudancas.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {i.mudancas.map((m) => (
                      <li key={m.coluna} className="text-texto-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
                        <span className="text-texto-3">{m.campo}</span>
                        <span className="line-through decoration-1 opacity-70">{traduzir(m.coluna, m.de)}</span>
                        <ArrowRight className="text-texto-3 size-3" aria-label="para" />
                        <span className="text-texto font-medium">{traduzir(m.coluna, m.para)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
          <div ref={fim} />
        </ol>
      )}

      {podeEditar && (
        <form
          className="border-borda-forte focus-within:border-marca bg-superficie flex items-end gap-2 rounded-lg border p-2 transition-colors"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <textarea
            rows={2}
            value={texto}
            maxLength={2000}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                enviar();
              }
            }}
            placeholder="Escreva um comentário… (Ctrl+Enter envia)"
            aria-label="Comentário"
            className="placeholder:text-texto-3 min-h-10 flex-1 resize-none bg-transparent px-1 text-[13.5px] outline-none"
          />
          <button className="btn btn-primario btn-icone size-8 shrink-0" disabled={pendente || !texto.trim()} aria-label="Enviar comentário">
            <Send className="size-3.5" />
          </button>
        </form>
      )}
    </div>
  );
}
