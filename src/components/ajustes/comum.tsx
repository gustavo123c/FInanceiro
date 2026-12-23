"use client";

import { useTransition } from "react";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";

export function Secao({
  id,
  titulo,
  descricao,
  acao,
  children,
}: {
  id: string;
  titulo: string;
  descricao?: string;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`t-${id}`} className="card scroll-mt-24 p-5 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`t-${id}`} className="text-[20px] font-semibold tracking-tight">
            {titulo}
          </h2>
          {descricao && <p className="text-texto-2 mt-0.5 text-[13px]">{descricao}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

type Res = { ok: true } | { ok: false; erro: string };

/** Roda uma ação do servidor e mostra o aviso de sucesso ou erro. */
export function useAcao() {
  const { toast } = useApp();
  const [pendente, iniciar] = useTransition();
  function rodar(f: () => Promise<Res>, sucesso?: string, depois?: () => void) {
    iniciar(async () => {
      const r = await semQueda(f);
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else {
        if (sucesso) toast({ mensagem: sucesso });
        depois?.();
      }
    });
  }
  return { pendente, rodar };
}

export const OPCOES_DIA = Array.from({ length: 31 }, (_, i) => i + 1);
