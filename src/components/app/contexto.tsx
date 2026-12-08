"use client";

import { createContext, useContext } from "react";
import type { DadosApp, TransacaoVista } from "@/lib/tipos-app";
import type { TipoMovimento } from "@/lib/financas/tipos";

export interface AvisoToast {
  mensagem: string;
  tipo?: "ok" | "erro";
  acao?: { rotulo: string; executar: () => void | Promise<void> };
  duracao?: number;
}

export interface ContextoApp {
  dados: DadosApp;
  toast: (t: AvisoToast) => void;
  abrirAdicionar: (opcoes?: { tipo?: TipoMovimento }) => void;
  abrirEdicao: (t: TransacaoVista) => void;
  destacado: string | null;
  destacar: (id: string) => void;
  excluir: (ids: string[]) => Promise<void>;
  duplicar: (id: string) => Promise<void>;
}

export const Contexto = createContext<ContextoApp | null>(null);

export function useApp(): ContextoApp {
  const c = useContext(Contexto);
  if (!c) throw new Error("useApp fora do AppShell");
  return c;
}
