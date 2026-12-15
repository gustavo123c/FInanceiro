"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, Car, Plane, Pizza, ShoppingCart, Sparkles, TrendingUp, type LucideIcon } from "lucide-react";
import { useMenosMovimento } from "./movimento";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Número que sobe até o valor final (ou aparece direto, se o aparelho pede menos animação). */
function useContador(alvo: number, menos: boolean, ms = 1800) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (menos) return;
    let quadro = 0;
    const inicio = performance.now() + 400;
    const passo = (agora: number) => {
      const t = Math.min(1, Math.max(0, (agora - inicio) / ms));
      setV(alvo * (1 - Math.pow(1 - t, 3)));
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [alvo, menos, ms]);
  return menos ? alvo : v;
}

type Exemplo = { texto: string; categoria: string; valor: number; icone: LucideIcon; cor: string };
const EXEMPLOS: Exemplo[] = [
  { texto: "uber 20,93", categoria: "Transporte", valor: 20.93, icone: Car, cor: "var(--info)" },
  { texto: "mercado 187,40", categoria: "Mercado", valor: 187.4, icone: ShoppingCart, cor: "var(--alerta)" },
  { texto: "ifood 54,90", categoria: "Delivery", valor: 54.9, icone: Pizza, cor: "var(--perigo)" },
];

/** Digita um exemplo, mostra como o site entende, apaga e passa para o próximo. */
function useDigitacao(menos: boolean) {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [fase, setFase] = useState<"digitando" | "pronto" | "apagando">("digitando");
  useEffect(() => {
    if (menos) return;
    const ex = EXEMPLOS[i];
    let t: ReturnType<typeof setTimeout>;
    if (fase === "digitando") {
      t = n < ex.texto.length ? setTimeout(() => setN(n + 1), 70 + Math.random() * 60) : setTimeout(() => setFase("pronto"), 350);
    } else if (fase === "pronto") {
      t = setTimeout(() => setFase("apagando"), 2200);
    } else {
      t =
        n > 0
          ? setTimeout(() => setN(n - 1), 28)
          : setTimeout(() => {
              setI((i + 1) % EXEMPLOS.length);
              setFase("digitando");
            }, 250);
    }
    return () => clearTimeout(t);
  }, [i, n, fase, menos]);
  if (menos) return { ex: EXEMPLOS[0], texto: EXEMPLOS[0].texto, pronto: true };
  return { ex: EXEMPLOS[i], texto: EXEMPLOS[i].texto.slice(0, n), pronto: fase === "pronto" };
}

const PONTOS = [62, 58, 66, 54, 60, 48, 52, 40, 44, 30, 36, 22, 26, 14];

export function Vitrine() {
  const menos = useMenosMovimento();
  const raiz = useRef<HTMLDivElement>(null);
  const saldo = useContador(3482.17, menos);
  const { ex, texto, pronto } = useDigitacao(menos);

  // Os cartões acompanham o mouse, cada um numa profundidade (efeito 3D).
  useEffect(() => {
    if (menos || !window.matchMedia("(pointer: fine)").matches) return;
    let quadro = 0;
    const mover = (e: globalThis.PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        raiz.current?.style.setProperty("--px", `${x * 14}px`);
        raiz.current?.style.setProperty("--py", `${y * 14}px`);
      });
    };
    window.addEventListener("pointermove", mover);
    return () => {
      window.removeEventListener("pointermove", mover);
      cancelAnimationFrame(quadro);
    };
  }, [menos]);

  const linha = PONTOS.map((y, k) => `${k === 0 ? "M" : "L"}${(k * 260) / (PONTOS.length - 1)},${y}`).join(" ");
  const Icone = ex.icone;

  return (
    <div ref={raiz} className="login-vitrine" aria-hidden>
      {/* Saldo do mês */}
      <div className="login-flutua login-surge top-8 left-0 w-[300px]" style={{ "--prof": 1, "--atraso": "350ms" } as React.CSSProperties}>
        <div className="login-vidro space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="text-texto-2 text-sm">Saldo de dezembro</span>
            <span className="bg-entrada-suave text-entrada inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold">
              <TrendingUp className="size-3" /> 12%
            </span>
          </div>
          <p className="valor text-3xl font-bold">{brl(saldo)}</p>
          <svg viewBox="0 0 260 72" className="h-[72px] w-full overflow-visible">
            <defs>
              <linearGradient id="login-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--marca)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--marca)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${linha} L260,72 L0,72 Z`} fill="url(#login-area)" className="login-area" />
            <path d={linha} fill="none" stroke="var(--marca)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="login-traco" />
            <circle cx="260" cy={PONTOS.at(-1)} r="4" fill="var(--marca)" className="login-area" />
          </svg>
        </div>
      </div>

      {/* Pix recebido */}
      <div className="login-flutua login-surge top-0 right-2 w-[240px]" style={{ "--prof": -0.7, "--atraso": "550ms" } as React.CSSProperties}>
        <div className="login-vidro flex items-center gap-3 p-4" style={{ "--boia": "-2s" } as React.CSSProperties}>
          <span className="bg-entrada-suave text-entrada grid size-10 shrink-0 place-items-center rounded-full">
            <ArrowDownLeft className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-texto-2 text-xs">Pix recebido · agora</p>
            <p className="valor text-entrada font-semibold">+ {brl(1250)}</p>
          </div>
        </div>
      </div>

      {/* Digite e o site entende */}
      <div className="login-flutua login-surge right-0 bottom-2 w-[280px]" style={{ "--prof": 1.5, "--atraso": "750ms" } as React.CSSProperties}>
        <div className="login-vidro space-y-3 p-4" style={{ "--boia": "-4s" } as React.CSSProperties}>
          <div className="bg-superficie-2 flex h-10 items-center gap-2 rounded-xl px-3 text-sm">
            <Sparkles className="text-marca size-4 shrink-0" />
            <span className="font-mono">{texto}</span>
            {!pronto && <span className="login-cursor" />}
          </div>
          <div className="h-9">
            {pronto && (
              <div key={ex.texto} className="login-resultado flex items-center gap-2.5">
                <span
                  className="grid size-9 place-items-center rounded-xl"
                  style={{ background: `color-mix(in srgb, ${ex.cor} 16%, transparent)`, color: ex.cor }}
                >
                  <Icone className="size-4" />
                </span>
                <span className="flex-1 text-sm font-medium">{ex.categoria}</span>
                <span className="valor text-sm font-semibold">− {brl(ex.valor)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Meta */}
      <div className="login-flutua login-surge bottom-0 left-10 w-[210px]" style={{ "--prof": -1.2, "--atraso": "950ms" } as React.CSSProperties}>
        <div className="login-vidro flex items-center gap-3 p-4" style={{ "--boia": "-1s" } as React.CSSProperties}>
          <svg viewBox="0 0 64 64" className="size-14 -rotate-90">
            <circle cx="32" cy="32" r="26" fill="none" stroke="var(--superficie-3)" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke="var(--invest)"
              strokeWidth="6"
              strokeLinecap="round"
              className="login-anel"
              style={{ "--fim": 163.4 * (1 - 0.68) } as React.CSSProperties}
            />
          </svg>
          <div>
            <p className="flex items-center gap-1 text-sm font-semibold">
              <Plane className="text-invest size-3.5" /> Viagem
            </p>
            <p className="text-texto-2 text-xs">68% da meta</p>
          </div>
        </div>
      </div>
    </div>
  );
}
