"use client";

import type { ModoCartao as Modo } from "@/lib/financas/tipos";

export const OPCOES_CARTAO: { valor: Modo; titulo: string; texto: string }[] = [
  {
    valor: "por_compra",
    titulo: "Por compra",
    texto: "Lanço cada compra do cartão. O pagamento da fatura vira transferência e não conta como gasto de novo.",
  },
  {
    valor: "so_fatura",
    titulo: "Só pela fatura",
    texto: "Não lanço as compras uma a uma. O pagamento da fatura é o gasto.",
  },
];

export function SeletorModoCartao({ valor, aoMudar, nome }: { valor: Modo; aoMudar: (m: Modo) => void; nome: string }) {
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {OPCOES_CARTAO.map((o) => (
        <label
          key={o.valor}
          className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors duration-150 ${
            valor === o.valor ? "border-marca bg-marca-suave" : "border-borda-forte hover:bg-superficie-2"
          }`}
        >
          <input type="radio" name={nome} className="mt-0.5 size-4 accent-[var(--marca)]" checked={valor === o.valor} onChange={() => aoMudar(o.valor)} />
          <span>
            <span className="block text-[14px] font-semibold">{o.titulo}</span>
            <span className="text-texto-2 mt-0.5 block text-[13px]">{o.texto}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
