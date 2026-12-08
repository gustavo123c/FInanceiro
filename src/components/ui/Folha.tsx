"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * Janela acessível (dialog nativo: prende o foco e fecha com Esc).
 * Computador: "centro" (modal), "lado" (painel à direita) ou "topo" (paleta).
 * Celular: sempre bottom sheet.
 */
export function Folha({
  aberta,
  onFechar,
  titulo,
  lado = "centro",
  children,
  rodape,
  semCabecalho,
}: {
  aberta: boolean;
  onFechar: () => void;
  titulo: string;
  lado?: "centro" | "lado" | "topo";
  children: React.ReactNode;
  rodape?: React.ReactNode;
  semCabecalho?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberta && !d.open) d.showModal();
    if (!aberta && d.open) d.close();
  }, [aberta]);

  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      className={`folha folha-${lado}`}
      onCancel={(e) => {
        e.preventDefault();
        onFechar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onFechar(); // clique fora
      }}
    >
      {aberta && (
        <>
          {!semCabecalho && (
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2 md:px-6 md:pt-5">
              <span aria-hidden className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-superficie-3 md:hidden" />
              <h2 className="text-[20px] font-semibold tracking-tight">{titulo}</h2>
              <button type="button" onClick={onFechar} className="btn btn-fantasma btn-icone -mr-2" aria-label="Fechar">
                <X className="size-5" />
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {rodape && <div className="shrink-0 border-t border-borda px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">{rodape}</div>}
        </>
      )}
    </dialog>
  );
}
