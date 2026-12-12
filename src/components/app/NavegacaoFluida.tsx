"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Resposta imediata ao toque enquanto a próxima tela carrega:
 * - a aba tocada acende na hora (useDestino);
 * - uma barra fina corre no topo;
 * - o conteúdo atual esmaece (html[data-navegando]).
 * Pega cliques em links internos e o evento "navegar" (disparado por quem usa router.push).
 */
const Destino = createContext<string | null>(null);
export const useDestino = () => useContext(Destino);

/** Avise que uma navegação por código (router.push) começou. */
export function avisarNavegacao(alvo: string) {
  window.dispatchEvent(new CustomEvent("navegar", { detail: alvo }));
}

type Estado = "parado" | "indo" | "fim";

export function NavegacaoFluida({ children }: { children: React.ReactNode }) {
  const caminho = usePathname();
  const params = useSearchParams();
  const atual = `${caminho}${params.size ? `?${params.toString()}` : ""}`;
  const [destino, setDestino] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado>("parado");
  const [visto, setVisto] = useState(atual);

  // A URL mudou: a navegação terminou.
  if (visto !== atual) {
    setVisto(atual);
    if (destino !== null) {
      setDestino(null);
      setEstado("fim");
    }
  }

  useEffect(() => {
    const iniciar = (alvo: string) => {
      if (alvo === `${location.pathname}${location.search}`) return;
      setDestino(alvo);
      setEstado("indo");
    };
    // Fase de captura: o Link do Next cancela o clique antes de ele chegar ao document.
    const aoClicar = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || (u.hash && u.pathname === location.pathname)) return;
      iniciar(`${u.pathname}${u.search}`);
    };
    const aoNavegar = (e: Event) => iniciar((e as CustomEvent<string>).detail);
    document.addEventListener("click", aoClicar, true);
    window.addEventListener("navegar", aoNavegar);
    return () => {
      document.removeEventListener("click", aoClicar, true);
      window.removeEventListener("navegar", aoNavegar);
    };
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute("data-navegando", estado === "indo");
    if (estado === "indo") {
      const t = setTimeout(() => {
        setDestino(null); // rede caiu: não fica preso
        setEstado("fim");
      }, 12000);
      return () => clearTimeout(t);
    }
    if (estado === "fim") {
      const t = setTimeout(() => setEstado("parado"), 450);
      return () => clearTimeout(t);
    }
  }, [estado]);

  return (
    <Destino.Provider value={destino}>
      {children}
      <div className="barra-progresso" data-estado={estado} aria-hidden />
    </Destino.Provider>
  );
}
