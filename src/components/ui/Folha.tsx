"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

/** Avisa os Toasts que uma janela abriu ou fechou: eles acompanham a que está por cima. */
const mudouJanela = () => window.dispatchEvent(new Event("saldo-janela"));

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
  // Ao fechar, o conteúdo fica na tela durante a animação de saída e só depois o dialog fecha.
  const [fechando, setFechando] = useState(false);
  const [anterior, setAnterior] = useState(aberta);
  if (anterior !== aberta) {
    setAnterior(aberta);
    setFechando(!aberta);
  }

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberta) {
      d.removeAttribute("data-fechando");
      if (!d.open) d.showModal();
      // O autoFocus do React age antes de a janela existir na tela; aqui o campo certo recebe o foco (e o teclado do celular).
      d.querySelector<HTMLElement>("[data-foco]")?.focus();
      mudouJanela();
      return;
    }
    if (!d.open) return;
    d.setAttribute("data-fechando", "");
    mudouJanela();
    // Com "reduzir movimento" a saída é só um esmaecer (ver app/estilos/movimento.css), com a mesma duração.
    const t = setTimeout(() => {
      d.close();
      d.removeAttribute("data-fechando");
      setFechando(false);
    }, 190);
    return () => clearTimeout(t);
  }, [aberta]);
  // Saiu da página ainda aberta.
  useEffect(() => () => void setTimeout(mudouJanela), []);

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
      {(aberta || fechando) && (
        <>
          {!semCabecalho && (
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2 md:px-6 md:pt-5">
              <span aria-hidden className="bg-superficie-3 absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full md:hidden" />
              <h2 className="text-[20px] font-semibold tracking-tight">{titulo}</h2>
              <button type="button" onClick={onFechar} className="btn btn-fantasma btn-icone -mr-2" aria-label="Fechar">
                <X className="size-5" />
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {rodape && <div className="border-borda shrink-0 border-t px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">{rodape}</div>}
        </>
      )}
    </dialog>
  );
}
