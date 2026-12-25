"use client";

// As janelas do site (lançar, editar, buscar, perguntar…). Ficam fora do primeiro carregamento: a tela aparece e responde
// antes, e elas são baixadas logo em seguida, com o aparelho livre. Quem tocar antes disso só espera a janela pedida.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

/** Sem internet na hora de baixar, a janela não abre, mas a tela continua de pé. */
const janela = <P extends object>(baixar: () => Promise<React.ComponentType<P>>) =>
  dynamic<P>(
    () =>
      baixar().catch(() => {
        const Nada: React.ComponentType<P> = () => null;
        return Nada;
      }),
    { ssr: false },
  );

export const ModalAdicionar = janela(() => import("./ModalAdicionar").then((m) => m.ModalAdicionar));
export const PainelEdicao = janela(() => import("./PainelEdicao").then((m) => m.PainelEdicao));
export const Paleta = janela(() => import("./Paleta").then((m) => m.Paleta));
export const AjudaAtalhos = janela(() => import("./Paleta").then((m) => m.AjudaAtalhos));
export const ModalCompartilhar = janela(() => import("./ModalCompartilhar").then((m) => m.ModalCompartilhar));
export const Assistente = janela(() => import("./Assistente").then((m) => m.Assistente));
export const Racha = janela(() => import("./Racha").then((m) => m.Racha));

/** true quando a tela já apareceu e o aparelho está livre. O Safari não tem requestIdleCallback: espera um pouco. */
export function useAparelhoLivre(): boolean {
  const [livre, setLivre] = useState(false);
  useEffect(() => {
    const pronto = () => setLivre(true);
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(pronto, { timeout: 3000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(pronto, 1200);
    return () => clearTimeout(id);
  }, []);
  return livre;
}
