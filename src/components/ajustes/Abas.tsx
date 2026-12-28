"use client";

import { useEffect, useState } from "react";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";

export interface Aba {
  id: string;
  rotulo: string;
  /** id de cada seção: é o do endereço (/ajustes#id). */
  secoes: string[];
  conteudo: React.ReactNode;
}

/** Ajustes por assunto. A aba vem do endereço: /ajustes#metas abre "Lançamentos", abre Metas e rola até lá. */
export function AbasAjustes({ abas }: { abas: Aba[] }) {
  const [ativa, setAtiva] = useState(abas[0].id);

  const { caixa, indicador } = useIndicadorDeslizante<HTMLDivElement>(ativa, false, '[aria-selected="true"]');

  useEffect(() => {
    const ir = (hash: string) => {
      const id = hash.slice(1);
      const aba = abas.find((a) => a.id === id || a.secoes.includes(id));
      if (!aba) return;
      setAtiva(aba.id);
      // Espera a aba aparecer: um elemento escondido não tem para onde rolar.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const secao = document.getElementById(id);
          if (secao instanceof HTMLDetailsElement) secao.open = true;
          secao?.scrollIntoView();
        }),
      );
    };
    // O Link do Next muda o endereço sem avisar por "hashchange", então o clique já diz para onde ir.
    const aoClicar = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href*="#"]');
      if (link?.pathname === location.pathname) ir(link.hash);
    };
    const aoMudar = () => ir(location.hash);
    aoMudar();
    window.addEventListener("hashchange", aoMudar);
    document.addEventListener("click", aoClicar);
    return () => {
      window.removeEventListener("hashchange", aoMudar);
      document.removeEventListener("click", aoClicar);
    };
  }, [abas]);

  // No celular as abas não cabem todas: a escolhida sempre fica à vista.
  useEffect(() => {
    const aba = document.getElementById(`aba-${ativa}`);
    const trilho = aba?.parentElement;
    if (aba && trilho) trilho.scrollLeft = aba.offsetLeft - (trilho.clientWidth - aba.offsetWidth) / 2;
  }, [ativa]);

  function escolher(id: string) {
    setAtiva(id);
    history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="mx-auto max-w-[760px]">
      <h1 className="titulo-pagina">Ajustes</h1>
      <div
        role="tablist"
        aria-label="Assuntos"
        className="trilho fundo-barra sticky top-16 z-20 -mx-4 mt-4 flex gap-5 overflow-x-auto px-4 md:mx-0 md:px-0"
        ref={caixa}
      >
        <span ref={indicador} className="indicador-deslizante indicador-linha" aria-hidden />
        {abas.map((a, i) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`aba-${a.id}`}
            aria-selected={a.id === ativa}
            aria-controls={`painel-${a.id}`}
            tabIndex={a.id === ativa ? 0 : -1}
            onClick={() => escolher(a.id)}
            onKeyDown={(e) => {
              const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!passo) return;
              e.preventDefault();
              e.stopPropagation(); // na página, as setas trocam de mês
              const proxima = abas[(i + passo + abas.length) % abas.length].id;
              escolher(proxima);
              document.getElementById(`aba-${proxima}`)?.focus();
            }}
            className={`h-12 shrink-0 text-[15px] whitespace-nowrap ${a.id === ativa ? "font-semibold" : "text-texto-2 hover:text-texto"}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      {abas.map((a) => (
        <div key={a.id} role="tabpanel" id={`painel-${a.id}`} aria-labelledby={`aba-${a.id}`} hidden={a.id !== ativa}>
          <div className="pt-4">{a.conteudo}</div>
        </div>
      ))}
    </div>
  );
}
