"use client";

// Preferências de aparência guardadas no navegador (aplicadas antes da pintura pelo layout).
export type Tema = "sistema" | "claro" | "escuro";
/** "sistema" segue o aparelho (no Windows: Efeitos de animação); as outras duas são escolha da pessoa e valem mais. */
export type Movimento = "sistema" | "completo" | "reduzido";
export type Densidade = "confortavel" | "compacta";

/** Avisa quem lê as preferências (useSyncExternalStore) que algo mudou. */
function avisar() {
  window.dispatchEvent(new Event("preferencias"));
}

export function assinarPreferencias(aviso: () => void) {
  window.addEventListener("preferencias", aviso);
  window.addEventListener("privado", aviso);
  return () => {
    window.removeEventListener("preferencias", aviso);
    window.removeEventListener("privado", aviso);
  };
}

export function lerTema(): Tema {
  return (localStorage.getItem("tema") as Tema) || "sistema";
}

export function aplicarTema(t: Tema) {
  localStorage.setItem("tema", t);
  const escuro = t === "escuro" || (t === "sistema" && !matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = escuro ? "dark" : "light";
  avisar();
}

export function lerDensidade(): Densidade {
  return (localStorage.getItem("densidade") as Densidade) || "confortavel";
}

export function aplicarDensidade(d: Densidade) {
  localStorage.setItem("densidade", d);
  document.documentElement.dataset.densidade = d;
  avisar();
}

export function privadoAtivo(): boolean {
  return document.documentElement.dataset.privado === "1";
}

export function alternarPrivado(): boolean {
  const novo = !privadoAtivo();
  if (novo) document.documentElement.dataset.privado = "1";
  else delete document.documentElement.dataset.privado;
  localStorage.setItem("privado", novo ? "1" : "0");
  window.dispatchEvent(new Event("privado"));
  return novo;
}

export function lerMovimento(): Movimento {
  return (localStorage.getItem("movimento") as Movimento) || "sistema";
}

export function aplicarMovimento(m: Movimento) {
  localStorage.setItem("movimento", m);
  const reduzido = m === "reduzido" || (m === "sistema" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  document.documentElement.dataset.movimento = reduzido ? "reduzido" : "completo";
  avisar();
}

/** Vale para o CSS e para o JavaScript: o atributo é posto antes da primeira pintura (ver layout.tsx). */
export function movimentoReduzido(): boolean {
  return document.documentElement.dataset.movimento === "reduzido";
}

/** Verdadeiro uma única vez por navegador: no computador, com as animações desligadas pelo sistema e sem escolha feita no site. */
export function avisarMovimentoParado(): boolean {
  if (!movimentoReduzido() || !matchMedia("(min-width: 1024px)").matches) return false;
  if (localStorage.getItem("movimento") || localStorage.getItem("movimento-avisado")) return false;
  localStorage.setItem("movimento-avisado", "1");
  return true;
}
