"use client";

import { useCallback, useRef, useState, type PointerEvent } from "react";
import { entrarComGoogle } from "../acoes";
import { FormCriar } from "./FormCriar";
import { FormEntrar } from "./FormEntrar";
import { useHash } from "./movimento";

type Modo = "entrar" | "criar";

const TEXTOS: Record<Modo, { titulo: string; sub: string }> = {
  entrar: { titulo: "Bem-vindo de volta 👋", sub: "Entre para ver como está o seu mês." },
  criar: { titulo: "Bora organizar? ✨", sub: "Só um usuário e uma senha. Sem e-mail, sem cartão." },
};

export function PainelAcesso({ google }: { google: boolean }) {
  const hash = useHash();
  const [escolhido, setModo] = useState<Modo | null>(null);
  const modo: Modo = escolhido ?? (hash === "#criar" ? "criar" : "entrar");
  const cartao = useRef<HTMLDivElement>(null);

  const trocar = (m: Modo) => {
    setModo(m);
    history.replaceState(null, "", m === "criar" ? "#criar" : window.location.pathname + window.location.search);
  };

  const tremer = useCallback(() => {
    const el = cartao.current;
    if (!el) return;
    el.removeAttribute("data-tremer");
    void el.offsetWidth;
    el.setAttribute("data-tremer", "");
  }, []);

  const luz = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
    e.currentTarget.style.setProperty("--luz", "1");
  };

  return (
    <div
      ref={cartao}
      className="login-cartao login-surge space-y-6 p-5 sm:p-7"
      style={{ "--atraso": "250ms" } as React.CSSProperties}
      onPointerMove={luz}
      onPointerLeave={(e) => e.currentTarget.style.setProperty("--luz", "0")}
      onAnimationEnd={(e) => e.animationName === "login-tremer" && e.currentTarget.removeAttribute("data-tremer")}
    >
      <div className="login-abas" data-modo={modo} role="tablist" aria-label="Entrar ou criar conta">
        <span className="login-aba-indicador" aria-hidden />
        <button type="button" role="tab" aria-selected={modo === "entrar"} onClick={() => trocar("entrar")}>
          Entrar
        </button>
        <button type="button" role="tab" aria-selected={modo === "criar"} onClick={() => trocar("criar")}>
          Criar conta
        </button>
      </div>

      <div key={`titulo-${modo}`} className="login-form space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">{TEXTOS[modo].titulo}</h2>
        <p className="text-texto-2 text-sm">{TEXTOS[modo].sub}</p>
      </div>

      {modo === "entrar" ? <FormEntrar key="entrar" aoErrar={tremer} /> : <FormCriar key="criar" aoErrar={tremer} />}

      {modo === "entrar" && google && (
        <>
          <div className="text-texto-3 flex items-center gap-3 text-sm">
            <span className="bg-borda h-px flex-1" /> ou <span className="bg-borda h-px flex-1" />
          </div>
          <form action={entrarComGoogle}>
            <button className="btn btn-secundario border-borda h-12 w-full rounded-[14px] border">
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              Entrar com Google
            </button>
          </form>
        </>
      )}

      <p className="text-texto-2 text-center text-sm">
        {modo === "entrar" ? (
          <>
            Ainda não tem conta?{" "}
            <button type="button" className="text-marca font-semibold hover:underline" onClick={() => trocar("criar")}>
              Crie uma agora
            </button>
          </>
        ) : (
          <>
            Já tem conta?{" "}
            <button type="button" className="text-marca font-semibold hover:underline" onClick={() => trocar("entrar")}>
              Entrar
            </button>
          </>
        )}
      </p>
    </div>
  );
}
