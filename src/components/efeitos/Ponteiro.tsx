"use client";

import { useEffect, useRef } from "react";
import { movimentoReduzido } from "@/lib/preferencias";

/** Distância em volta do botão em que ele começa a ser puxado, e o quanto ele sai do lugar no máximo. */
const CAMPO = 56;
const PUXAO = 9;
const CLICAVEL = "a, button, summary, label, select, [role=tab], [role=menuitem], input[type=checkbox], input[type=radio]";
const ESCRITA = "input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable=true]";

const limitar = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/** Um valor que persegue outro: cada quadro anda uma parte do que falta. */
type Par = { x: number; y: number; ax: number; ay: number };
const parado = (p: Par) => Math.abs(p.ax - p.x) < 0.05 && Math.abs(p.ay - p.y) < 0.05;
function andar(p: Par, parte: number) {
  p.x += (p.ax - p.x) * parte;
  p.y += (p.ay - p.y) * parte;
  if (parado(p)) {
    p.x = p.ax;
    p.y = p.ay;
  }
}

/**
 * Tudo o que segue o mouse: a luz no fundo, o anel do cursor, os botões que puxam (`data-ima`) e os cartões que
 * inclinam (`data-inclina="graus"`). `data-cursor="Texto"` escreve ao lado do cursor o que dá para fazer ali.
 * O cursor do sistema continua na tela: o anel só acompanha. Não existe no toque nem com as animações desligadas.
 */
export function Ponteiro({ linhas }: { linhas?: boolean }) {
  const luz = useRef<HTMLDivElement>(null);
  const chao = useRef<HTMLDivElement>(null);
  const anel = useRef<HTMLDivElement>(null);
  const nome = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const cursor: Par = { x: 0, y: 0, ax: 0, ay: 0 };
    const foco: Par = { x: 0, y: 0, ax: 0, ay: 0 };
    const puxados = new Map<HTMLElement, Par>();
    const inclinados = new Map<HTMLElement, Par>();
    let quadro = 0;
    let dentro = false;

    const guardar = (mapa: Map<HTMLElement, Par>, el: HTMLElement, ax: number, ay: number) => {
      const p = mapa.get(el);
      if (p) Object.assign(p, { ax, ay });
      else if (ax || ay) mapa.set(el, { x: 0, y: 0, ax, ay });
    };

    const pintar = () => {
      quadro = 0;
      andar(cursor, 0.3);
      andar(foco, 0.13);
      if (anel.current) anel.current.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0)`;
      if (luz.current && chao.current) {
        luz.current.style.transform = `translate3d(${foco.x}px, ${foco.y}px, 0)`;
        // O desenho do fundo fica preso à tela: quem anda é só a luz que o mostra.
        chao.current.style.transform = `translate3d(${-foco.x}px, ${-foco.y}px, 0)`;
      }
      let falta = !parado(cursor) || !parado(foco);
      for (const [el, p] of puxados) {
        andar(p, 0.2);
        el.style.translate = p.x || p.y ? `${p.x}px ${p.y}px` : "";
        if (!el.isConnected || (!p.x && !p.y && parado(p))) puxados.delete(el);
        else falta ||= !parado(p);
      }
      for (const [el, p] of inclinados) {
        andar(p, 0.16);
        el.style.transform = p.x || p.y ? `perspective(900px) rotateX(${-p.y}deg) rotateY(${p.x}deg)` : "";
        if (!el.isConnected || (!p.x && !p.y && parado(p))) inclinados.delete(el);
        else falta ||= !parado(p);
      }
      if (falta) agendar();
    };
    const agendar = () => {
      quadro ||= requestAnimationFrame(pintar);
    };

    const sair = () => {
      dentro = false;
      delete document.documentElement.dataset.ponteiro;
      for (const p of [...puxados.values(), ...inclinados.values()]) Object.assign(p, { ax: 0, ay: 0 });
      agendar();
    };

    const seguir = (alvo: Element | null, x: number, y: number) => {
      // Janelas abertas ficam por cima de tudo, inclusive do anel: ali vale o cursor comum.
      if (movimentoReduzido() || alvo?.closest("dialog")) {
        if (dentro) sair();
        return;
      }
      if (!dentro) {
        dentro = true;
        for (const p of [cursor, foco]) Object.assign(p, { x, y });
      }
      for (const p of [cursor, foco]) Object.assign(p, { ax: x, ay: y });

      const texto = alvo?.closest<HTMLElement>("[data-cursor]")?.dataset.cursor;
      document.documentElement.dataset.ponteiro = alvo?.closest(ESCRITA) ? "escrita" : texto ? "nome" : alvo?.closest(CLICAVEL) ? "alvo" : "livre";
      if (texto && nome.current) nome.current.textContent = texto;
      if (anel.current) anel.current.dataset.sobreMarca = String(!!alvo?.closest("[data-fundo-marca], .btn-marca"));

      for (const el of document.querySelectorAll<HTMLElement>("[data-ima]")) {
        const r = el.getBoundingClientRect();
        const p = puxados.get(el);
        const dx = x - (r.left + r.width / 2 - (p?.x ?? 0));
        const dy = y - (r.top + r.height / 2 - (p?.y ?? 0));
        const perto = r.width > 0 && Math.abs(dx) < r.width / 2 + CAMPO && Math.abs(dy) < r.height / 2 + CAMPO;
        guardar(puxados, el, perto ? limitar(dx * 0.24, PUXAO) : 0, perto ? limitar(dy * 0.24, PUXAO) : 0);
      }

      const cartao = alvo?.closest<HTMLElement>("[data-inclina]") ?? null;
      for (const [el, p] of inclinados) if (el !== cartao) Object.assign(p, { ax: 0, ay: 0 });
      if (cartao) {
        const r = cartao.getBoundingClientRect();
        const graus = Number(cartao.dataset.inclina) || 6;
        guardar(inclinados, cartao, limitar(((x - r.left) / r.width) * 2 - 1, 1) * graus, limitar(((y - r.top) / r.height) * 2 - 1, 1) * graus);
      }
      agendar();
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType === "mouse") seguir(e.target instanceof Element ? e.target : null, e.clientX, e.clientY);
      else if (dentro) sair();
    };
    // A página andou com o mouse parado: o que está embaixo dele mudou.
    const rolar = () => {
      if (dentro) seguir(document.elementFromPoint(cursor.ax, cursor.ay), cursor.ax, cursor.ay);
    };
    const apertar = (e: PointerEvent) => anel.current?.toggleAttribute("data-apertado", e.type === "pointerdown");

    document.addEventListener("pointermove", mover, { passive: true });
    addEventListener("scroll", rolar, { passive: true });
    document.addEventListener("pointerdown", apertar, { passive: true });
    document.addEventListener("pointerup", apertar, { passive: true });
    document.documentElement.addEventListener("pointerleave", sair);
    window.addEventListener("preferencias", sair);
    return () => {
      cancelAnimationFrame(quadro);
      sair();
      cancelAnimationFrame(quadro);
      for (const el of puxados.keys()) el.style.translate = "";
      for (const el of inclinados.keys()) el.style.transform = "";
      document.removeEventListener("pointermove", mover);
      removeEventListener("scroll", rolar);
      document.removeEventListener("pointerdown", apertar);
      document.removeEventListener("pointerup", apertar);
      document.documentElement.removeEventListener("pointerleave", sair);
      window.removeEventListener("preferencias", sair);
    };
  }, []);

  return (
    <div className="nao-imprimir" aria-hidden>
      <div ref={luz} className="holofote">
        <div ref={chao} className={`holofote-chao ${linhas ? "holofote-linhas" : ""}`} />
      </div>
      <div ref={anel} className="cursor-anel">
        <i />
        <span ref={nome} />
      </div>
    </div>
  );
}
