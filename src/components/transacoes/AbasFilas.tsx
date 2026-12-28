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

/** Endereço de cada visão e quantos itens esperam nela. */
export function useFilas() {
  const { dados } = useApp();
  const { link } = useMes();
  const base = link("/transacoes");
  return FILAS.map((f) => ({
    ...f,
    href: f.id ? `${base}${base.includes("?") ? "&" : "?"}fila=${f.id}` : base,
    quantos: f.id === "revisao" || f.id === "meus" || f.id === "espera" ? dados.contagens[f.id] : 0,
  }));
}

/** As visões da lista: o mês todo e as que têm algo esperando. As vazias ficam na janela de filtros. */
export function AbasFilas({ fila }: { fila: Fila | null }) {
  const filas = useFilas().filter((f) => !f.id || f.quantos > 0 || f.id === fila);
  const [toqueAba, setToqueAba] = useState(0);
  const { caixa: abas, indicador: sublinhado } = useIndicadorDeslizante(`${fila}-${toqueAba}`);
  if (filas.length < 2) return null;
  return (
    <nav ref={abas} aria-label="Visões" className="trilho relative -mx-4 mb-4 flex gap-1 overflow-x-auto px-4 md:-mx-3 md:px-0">
      <span
        ref={sublinhado}
        className="indicador-deslizante sublinhado-marca pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full opacity-0"
        aria-hidden
      />
      {filas.map((f) => {
        const ativa = f.id === fila;
        return (
          <Link
            key={f.rotulo}
            href={f.href}
            aria-current={ativa ? "page" : undefined}
            data-alvo-ativo={ativa}
            onClick={(e) => {
              // Desliza o sublinhado já no toque, sem esperar a lista chegar.
              abas.current?.querySelector('[data-alvo-ativo="true"]')?.setAttribute("data-alvo-ativo", "false");
              e.currentTarget.setAttribute("data-alvo-ativo", "true");
              setToqueAba((n) => n + 1);
            }}
            className={`-mb-px flex h-11 shrink-0 items-center gap-1.5 px-3 text-[14px] font-medium transition-colors md:h-10 ${
              ativa ? "text-texto" : "text-texto-2 hover:text-texto"
            }`}
          >
            {f.rotulo}
            {f.quantos > 0 && <span className="valor text-texto-3 font-normal">{f.quantos}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
