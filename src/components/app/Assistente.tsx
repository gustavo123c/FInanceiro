"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, PiggyBank, RotateCcw, Scale, Sparkles, Target, X, type LucideIcon } from "lucide-react";
import { perguntar, type RespostaAssistente } from "@/app/acoes-assistente";
import { Folha } from "@/components/ui/Folha";
import { BotaoMicrofone, useVoz } from "./Voz";
import { RespostaPergunta } from "./RespostaPergunta";
import { useApp } from "./contexto";

interface Troca {
  pergunta: string;
  resposta: RespostaAssistente | null;
}

/** Perguntas prontas, com o lugar que a pessoa mais usa no lugar do exemplo. */
function gruposDeSugestoes(lugar: string): { titulo: string; Icone: LucideIcon; perguntas: string[] }[] {
  return [
    { titulo: "Entender", Icone: Scale, perguntas: ["Como estou este mês?", "Onde gasto mais?", `Quanto gastei com ${lugar} este mês?`] },
    { titulo: "Planejar", Icone: Target, perguntas: ["Quanto posso gastar por dia?", "Posso gastar R$ 200?", "O que tenho para pagar?"] },
    { titulo: "Economizar", Icone: PiggyBank, perguntas: ["Em que posso cortar?", "Gastei mais que no mês passado?", "Quais são minhas assinaturas?"] },
  ];
}

/** "Pergunte": perguntas em português sobre os próprios números, digitadas ou faladas. */
export function Assistente({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const { toast, dados } = useApp();
  const [texto, setTexto] = useState("");
  const [conversa, setConversa] = useState<Troca[]>([]);
  // Última pergunta entendida: dá sentido a continuações como "e nos últimos 5 dias?"
  const anterior = useRef<string | undefined>(undefined);
  // Muda a cada "Nova conversa": a resposta de uma conversa já apagada é descartada.
  const sessao = useRef(0);
  const campo = useRef<HTMLInputElement>(null);
  const ultima = useRef<HTMLDivElement>(null);
  const voz = useVoz(
    (t) => enviar(t),
    (mensagem) => toast({ mensagem, tipo: "erro" }),
  );
  const pensando = conversa.length > 0 && conversa[conversa.length - 1].resposta === null;
  const lugar = dados.atalhos.find((a) => a.tipo === "saida")?.descricao ?? "mercado";

  async function enviar(p: string) {
    const pergunta = p.trim();
    if (!pergunta || pensando) return;
    const desta = sessao.current;
    setTexto("");
    setConversa((c) => [...c, { pergunta, resposta: null }]);
    let resposta: RespostaAssistente;
    try {
      resposta = await perguntar(pergunta, anterior.current);
    } catch {
      resposta = { texto: "Não consegui buscar seus números agora. Tente de novo.", fonte: "nenhuma", sugestoes: [pergunta] };
    }
    if (desta !== sessao.current) return;
    if (resposta.entendida) anterior.current = resposta.entendida;
    setConversa((c) => c.map((x, i) => (i === c.length - 1 ? { ...x, resposta } : x)));
  }

  function recomecar() {
    sessao.current++;
    anterior.current = undefined;
    setConversa([]);
    setTexto("");
    campo.current?.focus();
  }

  // A pergunta nova fica no alto, com a resposta inteira visível logo abaixo.
  useEffect(() => {
    if (conversa.length) ultima.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [conversa]);

  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Pergunte"
      lado="lado"
      semCabecalho
      rodape={
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar(texto);
          }}
        >
          <label htmlFor="pergunta" className="sr-only">
            Sua pergunta
          </label>
          <input
            ref={campo}
            id="pergunta"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={
              voz.ouvindo
                ? voz.parcial
                  ? `“${voz.parcial}”`
                  : "Ouvindo…"
                : conversa.length
                  ? "Continue: “e no mês passado?”"
                  : `Ex.: quanto gastei com ${lugar}?`
            }
            className="campo h-11 min-w-0 flex-1"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={300}
          />
          {voz.suportado && !texto && <BotaoMicrofone ouvindo={voz.ouvindo} onClick={voz.ouvindo ? voz.parar : voz.iniciar} />}
          {(texto || !voz.suportado) && (
            <button
              type="submit"
              className="btn btn-primario btn-icone size-11 shrink-0 rounded-full"
              disabled={!texto.trim() || pensando}
              aria-label="Perguntar"
            >
              <ArrowUp className="size-5" aria-hidden />
            </button>
          )}
        </form>
      }
    >
      <div className="pergunta-topo sticky top-0 z-10 flex items-center gap-3 px-5 pt-5 pb-3 md:px-6">
        <span aria-hidden className="bg-superficie-3 absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full md:hidden" />
        <span className="logo-marca size-8 shrink-0 rounded-lg" aria-hidden>
          <Sparkles className="size-4" />
        </span>
        <h2 className="min-w-0 flex-1 text-[20px] font-semibold tracking-tight">Pergunte</h2>
        {conversa.length > 0 && (
          <button type="button" onClick={recomecar} className="btn btn-fantasma btn-sm gap-1.5">
            <RotateCcw className="size-4" aria-hidden /> Nova conversa
          </button>
        )}
        <button type="button" onClick={onFechar} className="btn btn-fantasma btn-icone -mr-2" aria-label="Fechar">
          <X className="size-5" />
        </button>
      </div>

      {conversa.length === 0 ? (
        <div className="space-y-6 px-5 pt-3 pb-6 md:px-6">
          <p className="text-texto-2 text-[14.5px] leading-relaxed">Pergunte do seu jeito, escrevendo ou falando. Eu respondo com os seus lançamentos.</p>
          {dados.ia && (
            <p className="text-texto-2 text-[12.5px] leading-relaxed">
              Quando não sei responder sozinho, a pergunta vai para a IA da Anthropic com um resumo dos seus últimos 6 meses, os lançamentos dos últimos 30 dias
              e os nomes de quem tem valores na espera.
            </p>
          )}
          {gruposDeSugestoes(lugar).map(({ titulo, Icone, perguntas }) => (
            <section key={titulo}>
              <h3 className="text-texto-3 mb-1 flex items-center gap-2 text-[12.5px] font-medium">
                <Icone className="text-marca size-4" aria-hidden /> {titulo}
              </h3>
              <ul>
                {perguntas.map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => enviar(s)} className="pergunta-pronta toque">
                      <span className="min-w-0 flex-1">{s}</span>
                      <ArrowUp className="pergunta-seta size-4 shrink-0 rotate-45" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-6 px-5 pt-2 pb-6 md:px-6" aria-live="polite">
          {conversa.map((t, i) => {
            const fim = i === conversa.length - 1;
            return (
              <div key={i} ref={fim ? ultima : undefined} className="anim-baixo scroll-mt-20 space-y-3">
                <p className="pergunta-minha ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-[14.5px] break-words">{t.pergunta}</p>
                {t.resposta ? (
                  <RespostaPergunta resposta={t.resposta} onSair={onFechar} />
                ) : (
                  <p className="pergunta-pensando text-texto-2 inline-flex items-center gap-2.5 text-[13.5px]">
                    <span aria-hidden className="flex gap-1">
                      <i />
                      <i />
                      <i />
                    </span>
                    Fazendo as contas
                  </p>
                )}
                {fim && !!t.resposta?.sugestoes?.length && (
                  <div className="flex flex-wrap gap-2">
                    {t.resposta.sugestoes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => enviar(s)}
                        className="chip toque h-auto min-h-11 max-w-full rounded-2xl px-3.5 py-1.5 text-left whitespace-normal md:min-h-9"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Folha>
  );
}

/** Botão que abre o "Pergunte" (usado no Início e nos Relatórios). */
export function BotaoPerguntar({ className = "btn btn-secundario" }: { className?: string }) {
  const { abrirAssistente } = useApp();
  return (
    <button type="button" onClick={abrirAssistente} className={className}>
      <Sparkles className="text-marca size-4" aria-hidden /> Pergunte
    </button>
  );
}
