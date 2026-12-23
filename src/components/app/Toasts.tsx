"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
      className="anim-baixo toast-vidro pointer-events-auto flex w-full items-center gap-3 rounded-xl py-2.5 pr-2 pl-4 text-sm shadow-lg md:w-auto md:min-w-80"
    >
      <Icone className={`size-4 shrink-0 ${t.tipo === "erro" ? "text-perigo" : "opacity-70"}`} aria-hidden />
      <span className="min-w-0 flex-1">{t.mensagem}</span>
      {t.acao && (
        <button
          type="button"
          disabled={ocupado}
          onClick={async () => {
            setOcupado(true);
            try {
              await t.acao!.executar();
            } finally {
              onFechar();
            }
          }}
          className="text-marca hover:bg-marca-suave h-8 shrink-0 rounded-md px-3 font-semibold disabled:opacity-50"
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

/** A janela aberta por cima de todas (a que está se fechando não conta). */
const janelaAberta = () => [...document.querySelectorAll<HTMLDialogElement>("dialog[open]:not([data-fechando])")].at(-1) ?? null;

/**
 * Avisos. Com uma janela (dialog) aberta, o resto da página fica inerte e por baixo dela: por isso os avisos
 * entram na própria janela, e como popover ficam acima de tudo, clicáveis e lidos pelo leitor de tela.
 */
export function Toasts({ lista, remover }: { lista: ToastAtivo[]; remover: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [janela, setJanela] = useState<HTMLElement | null>(null);
  const vazia = lista.length === 0;

  useEffect(() => {
    if (vazia) return;
    const conferir = () => setJanela(janelaAberta());
    conferir();
    window.addEventListener("saldo-janela", conferir); // ver Folha.tsx
    return () => window.removeEventListener("saldo-janela", conferir);
  }, [vazia, lista]);

  useEffect(() => {
    const el = ref.current;
    if (!vazia && el?.isConnected && el.showPopover && !el.matches(":popover-open")) el.showPopover();
  }, [vazia, janela]);

  const avisos = (
    <div
      ref={ref}
      popover="manual"
      aria-live="polite"
      className="text-texto pointer-events-none fixed inset-x-0 top-auto bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] m-0 flex w-auto max-w-none flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 px-4 md:bottom-6"
    >
      {lista.slice(-3).map((t) => (
        <Item key={t.id} t={t} remover={remover} />
      ))}
    </div>
  );
  return janela && !vazia ? createPortal(avisos, janela) : avisos;
}
