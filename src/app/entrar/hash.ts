"use client";

import { useSyncExternalStore } from "react";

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
