"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import type { AvisoToast } from "./contexto";

export type ToastAtivo = AvisoToast & { id: number };

function Item({ t, remover }: { t: ToastAtivo; remover: (id: number) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const onFechar = () => remover(t.id);
  useEffect(() => {
    const ms = t.duracao ?? (t.acao ? 8000 : 4000);
    const timer = setTimeout(() => remover(t.id), ms);
    return () => clearTimeout(timer);
  }, [t, remover]);

  const Icone = t.tipo === "erro" ? AlertCircle : CheckCircle2;
  return (
    <div
      role={t.tipo === "erro" ? "alert" : "status"}
      className="anim-baixo bg-texto text-fundo pointer-events-auto flex w-full items-center gap-3 rounded-xl py-2.5 pr-2 pl-4 text-sm shadow-lg md:w-auto md:min-w-80"
    >
      <Icone className={`size-4 shrink-0 ${t.tipo === "erro" ? "text-perigo" : "opacity-70"}`} aria-hidden />
      <span className="min-w-0 flex-1">{t.mensagem}</span>
      {t.acao && (
        <button
          type="button"
          disabled={ocupado}
          onClick={async () => {
            setOcupado(true);
            await t.acao!.executar();
            onFechar();
          }}
          className="text-marca h-8 shrink-0 rounded-md px-3 font-semibold hover:bg-white/10 disabled:opacity-50"
          style={{ color: "color-mix(in srgb, var(--marca) 70%, var(--fundo))" }}
        >
          {t.acao.rotulo}
        </button>
      )}
      <button
        type="button"
        onClick={onFechar}
        aria-label="Fechar aviso"
        className="grid size-8 shrink-0 place-items-center rounded-md opacity-60 hover:opacity-100"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

export function Toasts({ lista, remover }: { lista: ToastAtivo[]; remover: (id: number) => void }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {lista.slice(-3).map((t) => (
        <Item key={t.id} t={t} remover={remover} />
      ))}
    </div>
  );
}
