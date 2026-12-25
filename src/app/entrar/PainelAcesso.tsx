"use client";

import { movimentoReduzido } from "@/lib/preferencias";
import { useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { Marca } from "@/components/Marca";
import { entrarComGoogle } from "@/app/acoes-sessao";
import { FormCriar } from "./FormCriar";
import { FormEntrar } from "./FormEntrar";
import { useHash } from "./hash";

type Modo = "entrar" | "criar";

const LINHAS = [
  ["Ontem", "Mercado", "R$ 187,40"],
  ["Ontem", "Uber", "R$ 24,50"],
  ["Segunda", "Farmácia", "R$ 42,90"],
  ["Domingo", "Almoço", "R$ 68,00"],
];

export function PainelAcesso({ google, avisos }: { google: boolean; avisos: ReactNode }) {
  const hash = useHash();
  const [escolhido, setModo] = useState<Modo | null>(null);
  const modo: Modo = escolhido ?? (hash === "#criar" ? "criar" : "entrar");
  const [nome, setNome] = useState("");
  const painel = useRef<HTMLDivElement>(null);
  const abas = useRef<HTMLDivElement>(null);

  const trocar = (m: Modo) => {
    setModo(m);
    history.replaceState(null, "", m === "criar" ? "#criar" : window.location.pathname + window.location.search);
  };
  const setas = (e: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const m: Modo = e.key === "Home" ? "entrar" : e.key === "End" ? "criar" : modo === "entrar" ? "criar" : "entrar";
    trocar(m);
    abas.current?.querySelector<HTMLButtonElement>(`#aba-${m}`)?.focus();
  };

  const tremer = useCallback(() => {
    if (movimentoReduzido()) return;
    painel.current?.animate({ transform: ["none", "translateX(-7px)", "translateX(5px)", "translateX(-3px)", "none"] }, { duration: 320, easing: "ease-out" });
  }, []);

  return (
    <div className="acesso" data-modo={modo}>
      <section className="acesso-capa">
        <Link href="/" aria-label="Saldo, página inicial" className="acesso-marca">
          <Marca sobreMarca />
        </Link>
        <div className="acesso-titulos">
          <p data-de="entrar" aria-hidden={modo !== "entrar"}>
            Seu mês,
            <br />
            linha por linha.
          </p>
          <p data-de="criar" aria-hidden={modo !== "criar"}>
            {nome.trim() ? (
              <>
                As contas de
                <br />
                <span className="acesso-nome">{nome.trim()}.</span>
              </>
            ) : (
              <>
                Suas contas
                <br />
                começam aqui.
              </>
            )}
          </p>
        </div>
        {/* Na conta nova a folha está em branco: as linhas do exemplo se apagam e sobra a primeira, para preencher. */}
        <ol className="acesso-folha" aria-hidden>
          <li>
            <span>Hoje</span>
            <span className="acesso-troca">
              <span data-de="entrar">Café</span>
              <span data-de="criar">Seu primeiro lançamento</span>
            </span>
            <span data-de="entrar">R$ 8,50</span>
          </li>
          {LINHAS.map(([dia, texto, valor]) => (
            <li key={texto}>
              <span data-de="entrar">{dia}</span>
              <span data-de="entrar">{texto}</span>
              <span data-de="entrar">{valor}</span>
            </li>
          ))}
        </ol>
      </section>

      <main className="acesso-lado">
        <div ref={painel} className="acesso-painel">
          {avisos}
          <div ref={abas} className="acesso-abas" role="tablist" aria-label="Entrar ou criar conta" onKeyDown={setas}>
            {(["entrar", "criar"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                id={`aba-${m}`}
                aria-selected={modo === m}
                aria-controls="painel-acesso"
                tabIndex={modo === m ? 0 : -1}
                onClick={() => trocar(m)}
              >
                {m === "entrar" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

          <div id="painel-acesso" role="tabpanel" aria-labelledby={`aba-${modo}`}>
            <h1 className="sr-only">{modo === "entrar" ? "Entrar no Saldo" : "Criar conta no Saldo"}</h1>
            {modo === "entrar" ? <FormEntrar aoErrar={tremer} /> : <FormCriar aoErrar={tremer} aoNomear={setNome} />}
            {modo === "entrar" && google && (
              <form action={entrarComGoogle} className="mt-3">
                <button className="acesso-botao acesso-botao-claro">Entrar com Google</button>
              </form>
            )}
          </div>

          <p className="acesso-pe">
            Sem cartão. <Link href="/privacidade">Como cuidamos dos seus dados</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
