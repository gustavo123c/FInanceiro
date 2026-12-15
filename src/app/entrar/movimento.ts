"use client";

import { useSyncExternalStore } from "react";

const CONSULTA = "(prefers-reduced-motion: reduce)";

function assinar(avisar: () => void) {
  const m = window.matchMedia(CONSULTA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}

/** true quando o aparelho pede menos animação (acessibilidade). */
export function useMenosMovimento() {
  return useSyncExternalStore(
    assinar,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}

function assinarHash(avisar: () => void) {
  window.addEventListener("hashchange", avisar);
  return () => window.removeEventListener("hashchange", avisar);
}

/** O "#..." do endereço (vazio no servidor). */
export function useHash() {
  return useSyncExternalStore(
    assinarHash,
    () => window.location.hash,
    () => "",
  );
}
