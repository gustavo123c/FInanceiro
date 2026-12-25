"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { concluirOnboarding } from "@/app/acoes-sessao";
import { IconeCategoria } from "@/components/Icone";
import { SeletorModoCartao } from "@/app/(app)/ajustes/ModoCartao";
import type { Categoria } from "@/lib/dados";
import type { ModoCartao } from "@/lib/financas/tipos";
import { semQueda } from "@/lib/acao-cliente";

// Categorias que o site usa nas próprias regras: não podem ser desmarcadas.
const FIXAS = new Set(["Cartão de crédito", "Transferência para pessoas", "Outros"]);

export function Onboarding({ categorias }: { categorias: Categoria[] }) {
  const [passo, setPasso] = useState(1);
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [modo, setModo] = useState<ModoCartao>("por_compra");
  const [salvando, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const alternar = (id: string) =>
    setDesmarcadas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-6 px-5 py-8">
      <div className="flex items-center gap-3">
        {passo > 1 && (
          <button onClick={() => setPasso(passo - 1)} aria-label="Voltar" className="-ml-2 rounded-full p-2">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <div className="flex flex-1 gap-1.5" aria-label={`Passo ${passo} de 3`}>
          {[1, 2, 3].map((p) => (
            <span key={p} className={`h-1.5 flex-1 rounded-full ${p <= passo ? "bg-marca" : "bg-borda"}`} />
          ))}
        </div>
      </div>

      {passo === 1 && (
        <>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">Com o que você costuma gastar?</h1>
            <p className="text-texto-2">Desmarque o que não faz sentido para você. Dá para criar e mudar categorias depois.</p>
          </div>
          <ul className="grid grid-cols-2 gap-2">
            {categorias.map((c) => {
              const ativa = !desmarcadas.has(c.id);
              const fixa = FIXAS.has(c.nome);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={ativa}
                    disabled={fixa}
                    onClick={() => alternar(c.id)}
                    className={`flex w-full items-center gap-2 rounded-2xl p-3 text-left text-sm ring-1 ${ativa ? "bg-superficie ring-borda font-medium" : "text-texto-3 ring-borda bg-transparent line-through"}`}
                  >
                    <span className="grid size-8 place-items-center rounded-full" style={{ color: c.cor, backgroundColor: `${c.cor}1f` }}>
                      <IconeCategoria tipo="saida" nome={c.icone} className="size-4" />
                    </span>
                    <span className="flex-1">{c.nome}</span>
                    {ativa && <Check className="text-marca size-4" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <button className="btn btn-primario mt-auto" onClick={() => setPasso(2)}>
            Continuar
          </button>
        </>
      )}

      {passo === 2 && (
        <>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">Como você usa o cartão de crédito?</h1>
            <p className="text-texto-2">Assim o site nunca conta o mesmo gasto duas vezes.</p>
          </div>
          <SeletorModoCartao nome="onboarding-cartao" valor={modo} aoMudar={setModo} />
          <button className="btn btn-primario mt-auto" onClick={() => setPasso(3)}>
            Continuar
          </button>
        </>
      )}

      {passo === 3 && (
        <>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">Tudo pronto!</h1>
            <p className="text-texto-2">
              Agora faça seu primeiro lançamento. É só escrever do seu jeito, como <b>“uber 24,50”</b> ou <b>“recebi 65 do caio ontem”</b>.
            </p>
          </div>
          <button
            className="btn btn-primario mt-auto"
            disabled={salvando}
            onClick={() =>
              iniciar(async () => {
                setErro(null);
                const r = await semQueda(() => concluirOnboarding({ modo, remover: [...desmarcadas] }));
                if (r && !r.ok) setErro(r.erro);
              })
            }
          >
            {salvando ? "Preparando…" : "Fazer meu primeiro lançamento"}
          </button>
          {erro && (
            <p role="alert" className="text-perigo text-center text-sm">
              {erro}
            </p>
          )}
        </>
      )}
    </main>
  );
}
