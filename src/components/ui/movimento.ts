import { movimentoReduzido } from "@/lib/preferencias";

/** A curva e o tempo de tudo o que o JavaScript move (os do CSS estão em app/estilos/tema.css). */
export const CURVA = "cubic-bezier(0.22, 1, 0.36, 1)";
export const TEMPO = 220;
/** Quem estava longe entra de perto: um bloco que atravessa a tela inteira distrai. */
const LONGE = 120;

/** O que vem depois de um elemento, no pai dele e nos pais dos pais, até o fim da tela, do menu ou da janela. */
function vizinhosAbaixo(el: Element): HTMLElement[] {
  const lista: HTMLElement[] = [];
  for (let n: Element | null = el; n && !n.matches("main, nav, dialog, body"); n = n.parentElement)
    for (let i = n.nextElementSibling; i; i = i.nextElementSibling) if (i instanceof HTMLElement) lista.push(i);
  return lista;
}

/**
 * Anota onde estão os blocos abaixo de `el` e devolve a função que, depois da mudança, os leva deslizando do lugar antigo ao novo.
 * O espaço muda de uma vez (sem animar altura, que refaz a página a cada quadro); só o desenho anda, com transform.
 */
export function anotarVizinhos(el: Element): () => void {
  if (movimentoReduzido()) return () => {};
  const antes = vizinhosAbaixo(el).map((v) => [v, v.getBoundingClientRect().top] as const);
  return () => {
    for (const [v] of antes) for (const a of v.getAnimations()) if (a.id === "vizinho") a.cancel();
    const depois = antes.map(([v, topo]) => [v, topo, v.getBoundingClientRect()] as const);
    for (const [v, topo, agora] of depois) {
      const andou = topo - agora.top;
      const fora = Math.min(topo, agora.top) > innerHeight || agora.bottom < 0;
      if (Math.abs(andou) < 1 || !agora.height || fora) continue;
      const dy = Math.max(-LONGE, Math.min(LONGE, andou));
      v.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: TEMPO, easing: CURVA, id: "vizinho" });
    }
  };
}
