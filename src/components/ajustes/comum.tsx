"use client";

import { useTransition } from "react";
import { useApp } from "@/components/app/contexto";
import { Dobra } from "@/components/ui/Dobra";
import { semQueda } from "@/lib/acao-cliente";

/** Um assunto dos Ajustes, recolhido até ser tocado. Um link com #id abre o assunto (ver Abas.tsx). */
export function Secao({
  id,
  titulo,
  descricao,
  acao,
  aberta,
  children,
}: {
  id: string;
  titulo: string;
  descricao?: string;
  acao?: React.ReactNode;
  aberta?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Dobra id={id} titulo={titulo} aberta={aberta} className="scroll-mt-36">
      {(descricao || acao) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          {descricao && <p className="text-texto-2 max-w-[60ch] min-w-0 text-[15px] text-pretty">{descricao}</p>}
          {acao}
        </div>
      )}
      {children}
    </Dobra>
  );
}

/** Roda uma ação do servidor e mostra o aviso de sucesso ou erro. */
export function useAcao() {
  const { toast } = useApp();
  const [pendente, iniciar] = useTransition();
  function rodar<T extends object>(
    f: () => Promise<({ ok: true } & T) | { ok: false; erro: string }>,
    sucesso?: string | ((r: T) => string),
    depois?: () => void,
  ) {
    iniciar(async () => {
      const r = await semQueda(f);
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else {
        if (sucesso) toast({ mensagem: typeof sucesso === "string" ? sucesso : sucesso(r) });
        depois?.();
      }
    });
  }
  return { pendente, rodar };
}

export const OPCOES_DIA = Array.from({ length: 31 }, (_, i) => i + 1);
