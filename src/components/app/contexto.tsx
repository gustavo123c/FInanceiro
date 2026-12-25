"use client";

import { createContext, useContext } from "react";
import type { DadosApp, Membro, TransacaoVista } from "@/lib/tipos-app";
import type { TipoMovimento } from "@/lib/financas/tipos";

export interface AvisoToast {
  mensagem: string;
  tipo?: "ok" | "erro";
  acao?: { rotulo: string; executar: () => void | Promise<void> };
  duracao?: number;
}

export interface ContextoApp {
  dados: DadosApp;
  /** admin ou editor: pode criar e alterar (visualizador só lê) */
  podeEditar: boolean;
  membro: (id: string | null | undefined) => Membro | null;
  abrirCompartilhar: () => void;
  /** Assistente "Pergunte" */
  abrirAssistente: () => void;
  /** Abre o "Pergunte" já com esta pergunta feita */
  fazerPergunta: (pergunta: string) => void;
  /** Rachar um gasto entre pessoas */
  abrirRacha: (t: TransacaoVista) => void;
  toast: (t: AvisoToast) => void;
  abrirAdicionar: (opcoes?: { tipo?: TipoMovimento; voz?: boolean; texto?: string }) => void;
  abrirEdicao: (t: TransacaoVista) => void;
  destacado: string | null;
  destacar: (id: string) => void;
  /** Cancela lançamentos (nunca apaga), com "Desfazer" */
  cancelar: (ids: string[]) => Promise<void>;
  duplicar: (id: string) => Promise<void>;
}

export const Contexto = createContext<ContextoApp | null>(null);

export function useApp(): ContextoApp {
  const c = useContext(Contexto);
  if (!c) throw new Error("useApp fora do AppShell");
  return c;
}
