"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, MicOff } from "lucide-react";

// A Web Speech API não está nos tipos do TypeScript; só o que usamos.
interface ResultadoFala {
  isFinal: boolean;
  0: { transcript: string };
}
interface EventoFala {
  resultIndex: number;
  results: ArrayLike<ResultadoFala>;
}
interface Reconhecedor {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Construtor = new () => Reconhecedor;

function construtor(): Construtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Construtor; webkitSpeechRecognition?: Construtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const nada = () => () => {};

/** Reconhecimento de voz em português. `aoTerminar` recebe a frase final. */
export function useVoz(aoTerminar: (texto: string) => void, aoErro?: (mensagem: string) => void) {
  const suportado = useSyncExternalStore(
    nada,
    () => construtor() !== null,
    () => false,
  );
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState("");
  const rec = useRef<Reconhecedor | null>(null);
  const terminar = useRef(aoTerminar);
  const erro = useRef(aoErro);
  useEffect(() => {
    terminar.current = aoTerminar;
    erro.current = aoErro;
  });

  const parar = useCallback(() => rec.current?.stop(), []);

  const iniciar = useCallback(() => {
    const C = construtor();
    if (!C) return;
    rec.current?.abort();
    const r = new C();
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let final = "";
    r.onresult = (e) => {
      let provisorio = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript;
        else provisorio += res[0].transcript;
      }
      setParcial((final + " " + provisorio).trim());
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      erro.current?.(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Permita o uso do microfone para falar o lançamento."
          : e.error === "no-speech"
            ? "Não ouvi nada. Toque no microfone e fale de novo."
            : "Não consegui ouvir agora. Tente de novo.",
      );
    };
    r.onend = () => {
      setOuvindo(false);
      rec.current = null;
      const t = final.trim();
      if (t) terminar.current(t);
    };
    rec.current = r;
    setParcial("");
    setOuvindo(true);
    navigator.vibrate?.(10);
    try {
      r.start();
    } catch {
      setOuvindo(false);
    }
  }, []);

  useEffect(() => () => rec.current?.abort(), []);
  return { suportado, ouvindo, parcial, iniciar, parar };
}

export function BotaoMicrofone({ ouvindo, onClick, className = "" }: { ouvindo: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ouvindo}
      aria-label={ouvindo ? "Parar de ouvir" : "Falar o lançamento"}
      className={`toque relative grid size-11 shrink-0 place-items-center rounded-full transition-colors ${
        ouvindo ? "bg-perigo text-white" : "text-marca hover:bg-marca-suave"
      } ${className}`}
    >
      {ouvindo && <span className="microfone-onda absolute inset-0 rounded-full" aria-hidden />}
      {ouvindo ? <MicOff className="relative size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
    </button>
  );
}
