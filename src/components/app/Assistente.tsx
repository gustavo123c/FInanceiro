"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { perguntar, type RespostaAssistente } from "@/app/acoes-assistente";
import { Folha } from "@/components/ui/Folha";
import { BotaoMicrofone, useVoz } from "./Voz";
import { useApp } from "./contexto";

const SUGESTOES = [
  "Quanto posso gastar por dia?",
  "Quanto gastei com Uber este mês?",
  "Quanto gastei nos últimos 5 dias?",
  "Em que posso cortar?",
  "Quem me deve?",
  "Quanto sobrou no mês passado?",
  "Quais são minhas assinaturas?",
];

interface Troca {
  pergunta: string;
  resposta: RespostaAssistente | null;
}

/** "Pergunte": perguntas em português sobre os próprios números, digitadas ou faladas. */
export function Assistente({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const { toast } = useApp();
  const [texto, setTexto] = useState("");
  const [conversa, setConversa] = useState<Troca[]>([]);
  // Última pergunta entendida: dá sentido a continuações como "e nos últimos 5 dias?"
  const anterior = useRef<string | undefined>(undefined);
  const [pensando, iniciar] = useTransition();
  const fim = useRef<HTMLDivElement>(null);
  const voz = useVoz(
    (t) => enviar(t),
    (mensagem) => toast({ mensagem, tipo: "erro" }),
  );

  function enviar(p: string) {
    const pergunta = p.trim();
    if (!pergunta || pensando) return;
    setTexto("");
    setConversa((c) => [...c, { pergunta, resposta: null }]);
    iniciar(async () => {
      let resposta: RespostaAssistente;
      try {
        resposta = await perguntar(pergunta, anterior.current);
        if (resposta.entendida) anterior.current = resposta.entendida;
      } catch {
        resposta = { texto: "Não consegui buscar seus números agora. Tente de novo.", fonte: "nenhuma" };
      }
      setConversa((c) => c.map((x, i) => (i === c.length - 1 ? { ...x, resposta } : x)));
    });
  }

  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [conversa]);

  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Pergunte"
      rodape={
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            enviar(texto);
          }}
        >
          <label htmlFor="pergunta" className="sr-only">
            Sua pergunta
          </label>
          <input
            id="pergunta"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={voz.ouvindo ? (voz.parcial ? `“${voz.parcial}”` : "Ouvindo…") : "Ex.: quanto gastei com mercado?"}
            className="campo h-11 min-w-0 flex-1"
            autoComplete="off"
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
      <div className="space-y-4 px-5 pt-2 pb-5 md:px-6" aria-live="polite">
        {conversa.length === 0 && (
          <div>
            <p className="text-texto-2 flex items-center gap-2 text-[14px]">
              <Sparkles className="text-marca size-4" aria-hidden /> Pergunte sobre o seu dinheiro, por escrito ou falando.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGESTOES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviar(s)}
                  className="toque bg-superficie-2 hover:bg-superficie-3 min-h-11 rounded-full px-3.5 text-left text-[13px] md:min-h-9"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {conversa.map((t, i) => (
          <div key={i} className="anim-baixo space-y-2">
            <p className="bg-marca text-marca-texto ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-[14px]">{t.pergunta}</p>
            <div className="bg-superficie-2 w-fit max-w-[92%] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[14px] leading-relaxed">
              {t.resposta ? (
                <>
                  <p className="whitespace-pre-line">{t.resposta.texto}</p>
                  {t.resposta.itens && t.resposta.itens.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {t.resposta.itens.map((x) =>
                        t.resposta!.fonte === "nenhuma" ? (
                          <li key={x}>
                            <button type="button" onClick={() => enviar(x)} className="text-marca text-left hover:underline">
                              {x}
                            </button>
                          </li>
                        ) : (
                          <li key={x} className="text-texto-2 before:mr-1.5 before:content-['•']">
                            {x}
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                  {t.resposta.fonte === "ia" && (
                    <p className="text-texto-3 mt-1.5 text-[11.5px]">Resposta gerada por IA a partir dos seus números. Confira antes de decidir.</p>
                  )}
                </>
              ) : (
                <span className="text-texto-3 inline-flex gap-1" aria-label="Pensando">
                  <span className="esqueleto size-2 rounded-full" />
                  <span className="esqueleto size-2 rounded-full" />
                  <span className="esqueleto size-2 rounded-full" />
                </span>
              )}
            </div>
          </div>
        ))}
        <div ref={fim} />
      </div>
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
