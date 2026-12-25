"use client";

import { useEffect, useState } from "react";

export interface Aba {
  id: string;
  rotulo: string;
  /** id e nome de cada seção; o id é o do endereço (/ajustes#id). */
  secoes: [string, string][];
  conteudo: React.ReactNode;
}

/** Ajustes em quatro assuntos. A aba vem do endereço: /ajustes#metas abre "Lançamentos" e rola até Metas. */
export function AbasAjustes({ abas }: { abas: Aba[] }) {
  const [ativa, setAtiva] = useState(abas[0].id);

  useEffect(() => {
    const ir = (hash: string) => {
      const id = hash.slice(1);
      const aba = abas.find((a) => a.id === id || a.secoes.some(([s]) => s === id));
      if (!aba) return;
      setAtiva(aba.id);
      // Espera a aba aparecer: um elemento escondido não tem para onde rolar.
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView()));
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
        className="border-borda trilho fundo-barra sticky top-16 z-20 -mx-4 mt-4 flex gap-5 overflow-x-auto border-b px-4 md:mx-0 md:px-0 lg:top-14"
      >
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
            className={`-mb-px h-12 shrink-0 border-b-2 text-[15px] whitespace-nowrap ${a.id === ativa ? "border-marca font-semibold" : "text-texto-2 hover:text-texto border-transparent"}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      {abas.map((a) => (
        <div key={a.id} role="tabpanel" id={`painel-${a.id}`} aria-labelledby={`aba-${a.id}`} hidden={a.id !== ativa}>
          {/* Com até três seções, tudo já está perto: um segundo menu só atrapalha. */}
          {a.secoes.length > 3 ? (
            <nav aria-label={`Seções de ${a.rotulo}`} className="trilho -mx-4 mt-4 mb-8 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
              {a.secoes.map(([id, rotulo]) => (
                <a key={id} href={`#${id}`} className="chip">
                  {rotulo}
                </a>
              ))}
            </nav>
          ) : (
            <div className="h-7" />
          )}
          <div className="space-y-12">{a.conteudo}</div>
        </div>
      ))}
    </div>
  );
}
