"use client";

// Preferências de aparência guardadas no navegador (aplicadas antes da pintura pelo layout).
export type Tema = "sistema" | "claro" | "escuro";
export type Densidade = "confortavel" | "compacta";

export function lerTema(): Tema {
  return (localStorage.getItem("tema") as Tema) || "sistema";
}

export function aplicarTema(t: Tema) {
  localStorage.setItem("tema", t);
  const escuro = t === "escuro" || (t === "sistema" && !matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = escuro ? "dark" : "light";
}

export function lerDensidade(): Densidade {
  return (localStorage.getItem("densidade") as Densidade) || "confortavel";
}

export function aplicarDensidade(d: Densidade) {
  localStorage.setItem("densidade", d);
  document.documentElement.dataset.densidade = d;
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
