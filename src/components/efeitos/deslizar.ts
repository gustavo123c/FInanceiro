import { movimentoReduzido } from "@/lib/preferencias";

const suave = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
let parar: (() => void) | null = null;

/**
 * Rola a página até `destino` mostrando o caminho. Feito à mão porque o navegador ignora `scroll-behavior: smooth` quando
 * o sistema está com as animações desligadas, mesmo que a pessoa as tenha ligado no Saldo. Qualquer gesto interrompe.
 */
export function deslizarAte(destino: number) {
  parar?.();
  const inicio = scrollY;
  const fim = Math.max(0, Math.min(destino, document.documentElement.scrollHeight - innerHeight));
  const distancia = Math.abs(fim - inicio);
  if (movimentoReduzido() || distancia < 2) return scrollTo({ top: fim, behavior: "instant" });
  const duracao = Math.min(900, 420 + distancia * 0.14);
  const gestos = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  let quadro = 0;
  let zero = 0;
  const fechar = () => {
    cancelAnimationFrame(quadro);
    for (const g of gestos) removeEventListener(g, fechar);
    parar = null;
  };
  const passo = (agora: number) => {
    zero ||= agora;
    const p = Math.min(1, (agora - zero) / duracao);
    scrollTo({ top: inicio + (fim - inicio) * suave(p), behavior: "instant" });
    if (p < 1) quadro = requestAnimationFrame(passo);
    else fechar();
  };
  for (const g of gestos) addEventListener(g, fechar, { passive: true });
  parar = fechar;
  quadro = requestAnimationFrame(passo);
}

/** Atalho para uma parte da mesma página: desliza até ela, atualiza o endereço e leva o foco junto. */
export function irPara(id: string) {
  const alvo = document.getElementById(id);
  if (!alvo) return;
  const folga = parseFloat(getComputedStyle(alvo).scrollMarginTop) || 0;
  deslizarAte(alvo.getBoundingClientRect().top + scrollY - folga);
  history.replaceState(history.state, "", `#${id}`);
  alvo.tabIndex = -1;
  alvo.focus({ preventScroll: true });
}
