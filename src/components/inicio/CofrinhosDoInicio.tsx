import Link from "next/link";
import type { CofrinhoComSaldo } from "@/lib/dados/cofrinhos";
import { situacaoDoCofrinho } from "@/lib/financas/cofrinhos";
import { formatarBRL } from "@/lib/financas/dinheiro";

/** Os cofrinhos abertos, com quanto já tem e o que guardar no mês. */
export function CofrinhosDoInicio({ cofrinhos, hoje }: { cofrinhos: CofrinhoComSaldo[]; hoje: string }) {
  return (
    <section className="painel" aria-labelledby="titulo-cofrinhos">
      <div className="flex items-center justify-between gap-3">
        <h2 id="titulo-cofrinhos" className="titulo-secao">
          Cofrinhos
        </h2>
        <Link href="/cofrinhos" className="text-marca -my-3 flex min-h-11 items-center text-[14px] font-medium hover:underline">
          Ver todos
        </Link>
      </div>
      <ul className="divide-borda mt-1 divide-y">
        {cofrinhos.slice(0, 3).map((c) => {
          const s = situacaoDoCofrinho(c, c.guardado, hoje);
          return (
            <li key={c.id} className="py-2.5">
              <div className="flex items-baseline gap-2 text-[14px]">
                <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                <span className="text-texto-2 shrink-0 text-[12.5px]">
                  <span className="valor text-texto">{formatarBRL(c.guardado)}</span> de <span className="valor">{formatarBRL(c.objetivoCentavos)}</span>
                </span>
              </div>
              <div className="bg-superficie-2 mt-1.5 h-1.5 rounded-full" aria-hidden>
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(2, s.fracao * 100)}%`, background: s.ritmo === "completo" ? "var(--entrada)" : "var(--marca)" }}
                />
              </div>
              <p className={`mt-1 text-[12px] ${s.ritmo === "atrasado" ? "text-alerta" : s.ritmo === "completo" ? "text-entrada" : "text-texto-3"}`}>
                {s.ritmo === "completo"
                  ? "Objetivo alcançado"
                  : s.ritmo === "atrasado"
                    ? `${formatarBRL(s.atraso)} atrás do ritmo`
                    : s.porMes
                      ? `${formatarBRL(s.porMes)} por mês`
                      : `Faltam ${formatarBRL(s.falta)}`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
