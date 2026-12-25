"use client";

import { useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/app/contexto";
import { useMes } from "@/components/app/navegacao";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";

export type Fila = "revisao" | "meus" | "abertos" | "espera";
export const FILAS: { id: Fila | null; rotulo: string; descricao: string }[] = [
  { id: null, rotulo: "Todos", descricao: "" },
  {
    id: "espera",
    rotulo: "Na espera",
    descricao: "Dinheiro sem data certa, como alguém que te deve. Fica fora dos totais até você marcar que recebeu ou pagou.",
  },
  { id: "revisao", rotulo: "Aguardando aprovação", descricao: "Pendentes e em revisão, de qualquer mês." },
  { id: "meus", rotulo: "Atribuídos a mim", descricao: "Tudo em aberto com você como responsável." },
  { id: "abertos", rotulo: "A pagar e receber", descricao: "Tudo que ainda não foi pago, por vencimento." },
];

/** As visões da lista: o mês todo ou só o que espera uma ação. */
export function AbasFilas({ fila }: { fila: Fila | null }) {
  const { dados } = useApp();
  const { link } = useMes();
  const [toqueAba, setToqueAba] = useState(0);
  const { caixa: abas, indicador: sublinhado } = useIndicadorDeslizante(`${fila}-${toqueAba}`);
  const linkFila = (f: Fila | null) => {
    const base = link("/transacoes");
    return f ? `${base}${base.includes("?") ? "&" : "?"}fila=${f}` : base;
  };
  return (
    <nav ref={abas} aria-label="Visões" className="border-borda trilho relative -mx-4 mb-3 flex gap-1 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
      <span
        ref={sublinhado}
        className="indicador-deslizante sublinhado-marca pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full opacity-0"
        aria-hidden
      />
      {FILAS.map((f) => {
        const ativa = f.id === fila;
        const n = f.id === "revisao" ? dados.contagens.revisao : f.id === "meus" ? dados.contagens.meus : f.id === "espera" ? dados.contagens.espera : 0;
        return (
          <Link
            key={f.rotulo}
            href={linkFila(f.id)}
            aria-current={ativa ? "page" : undefined}
            data-alvo-ativo={ativa}
            onClick={(e) => {
              // Desliza o sublinhado já no toque, sem esperar a lista chegar.
              abas.current?.querySelector('[data-alvo-ativo="true"]')?.setAttribute("data-alvo-ativo", "false");
              e.currentTarget.setAttribute("data-alvo-ativo", "true");
              setToqueAba((n) => n + 1);
            }}
            className={`-mb-px flex h-11 shrink-0 items-center gap-1.5 px-3 text-[14px] font-medium transition-colors md:h-9 md:px-2.5 md:text-[13px] ${
              ativa ? "text-texto" : "text-texto-2 hover:text-texto"
            }`}
          >
            {f.rotulo}
            {n > 0 && <span className="valor bg-superficie-3 text-texto-2 rounded px-1.5 text-[12px]">{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
