"use client";

import { useState } from "react";
import type { CalendarioDoMes, DiaDoCalendario } from "@/lib/financas/calendario";
import { dataCurta } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { rotuloDiaLongo } from "@/lib/financas/periodo";

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** No quadradinho cabe pouco: sem centavos, e milhares como "1,2 mil". O valor inteiro aparece ao tocar. */
function curto(centavos: number): string {
  const reais = Math.round(Math.abs(centavos) / 100);
  const texto = reais < 1000 ? String(reais) : `${(reais / 1000).toLocaleString("pt-BR", { maximumFractionDigits: reais < 10_000 ? 1 : 0 })} mil`;
  return centavos < 0 && reais > 0 ? `−${texto}` : texto;
}

const descrever = (d: DiaDoCalendario, hoje: string) =>
  [
    rotuloDiaLongo(d.data, hoje),
    d.entra > 0 && `entra ${formatarBRL(d.entra)}`,
    d.sai > 0 && `sai ${formatarBRL(d.sai)}`,
    `${d.sobra < 0 ? "falta" : "sobra"} ${formatarBRL(Math.abs(d.sobra))}`,
  ]
    .filter(Boolean)
    .join(", ");

export function CalendarioDoDinheiro({ vazios, dias, pior, hoje }: CalendarioDoMes & { hoje: string }) {
  const [escolhido, setEscolhido] = useState(() => (dias.find((d) => d.data === hoje) ?? dias.find((d) => d.itens.length) ?? dias[0]).data);
  const dia = dias.find((d) => d.data === escolhido)!;
  return (
    <div className="grid gap-7 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <div>
        {pior && (
          <p className="mb-4 text-[16px] text-pretty">
            {pior.sobra < 0 ? (
              <>
                O dia mais apertado é <b className="font-semibold">{dataCurta(pior.data, hoje)}</b>: faltam{" "}
                <b className="valor text-perigo font-semibold">{formatarBRL(-pior.sobra)}</b>.
              </>
            ) : (
              <>
                O mês não fica negativo. No dia mais apertado, {dataCurta(pior.data, hoje)}, sobram{" "}
                <b className="valor font-semibold">{formatarBRL(pior.sobra)}</b>.
              </>
            )}
          </p>
        )}
        <div className="grid grid-cols-7" aria-hidden>
          {SEMANA.map((s) => (
            <span key={s} className="text-texto-3 pb-2 text-center text-[12px]">
              {s.slice(0, 3)}
            </span>
          ))}
        </div>
        <ol className="border-borda-forte grid grid-cols-7 border-t">
          {dias.map((d, i) => {
            const ativo = d.data === escolhido;
            return (
              <li key={d.data} className="border-borda border-b" style={i === 0 ? { gridColumnStart: vazios + 1 } : undefined}>
                <button
                  type="button"
                  aria-pressed={ativo}
                  aria-current={d.data === hoje ? "date" : undefined}
                  onClick={() => setEscolhido(d.data)}
                  className={`toque flex h-[68px] w-full flex-col items-center gap-1 rounded-lg pt-1.5 md:h-[84px] ${ativo ? "bg-superficie-3" : ""}`}
                >
                  <span className="sr-only">{descrever(d, hoje)}</span>
                  <span
                    aria-hidden
                    className={`grid size-6 place-items-center rounded-full text-[13px] ${d.data === hoje ? "bg-(--tinta) font-semibold text-(--tinta-texto)" : d.previsto ? "text-texto-2" : "font-medium"}`}
                  >
                    {Number(d.data.slice(8))}
                  </span>
                  <span aria-hidden className="flex h-1.5 gap-1">
                    {d.entra > 0 && <span className="bg-entrada size-1.5 rounded-full" />}
                    {d.sai > 0 && <span className="size-1.5 rounded-full" style={{ background: "var(--serie-gasto)" }} />}
                  </span>
                  <span aria-hidden className={`valor text-[11px] whitespace-nowrap md:text-[13px] ${d.sobra < 0 ? "text-perigo" : "text-texto-2"}`}>
                    {curto(d.sobra)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="text-texto-3 mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
          <span className="flex items-center gap-1.5">
            <span className="bg-entrada size-1.5 rounded-full" aria-hidden /> entra
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ background: "var(--serie-gasto)" }} aria-hidden /> sai
          </span>
          <span>O número é o que sobra no fim do dia.</span>
        </p>
      </div>

      <section className="painel h-fit" aria-live="polite" aria-labelledby="titulo-dia">
        <h2 id="titulo-dia" className="titulo-secao">
          {rotuloDiaLongo(dia.data, hoje)}
        </h2>
        <p className={`valor mt-2 text-[28px] leading-tight font-semibold ${dia.sobra < 0 ? "text-perigo" : ""}`}>{formatarBRL(dia.sobra)}</p>
        <p className="text-texto-3 text-[13px]">{dia.previsto ? "previsto para o fim do dia" : "no fim do dia"}</p>
        {dia.itens.length ? (
          <ul className="divide-borda mt-3 divide-y">
            {dia.itens.map((x, i) => (
              <li key={i} className="flex min-h-12 items-center gap-3 py-2 text-[15px]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{x.descricao}</span>
                  {!x.feito && <span className="text-texto-3 block text-[12px]">{x.tipo === "entrada" ? "a receber" : "a pagar"}</span>}
                </span>
                <span className={`valor shrink-0 ${x.tipo === "entrada" ? "text-entrada" : ""}`}>
                  {x.tipo === "entrada" ? "+" : "−"}
                  {formatarBRL(x.valorCentavos)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-texto-2 mt-3 text-[14px]">{dia.previsto ? "Nada marcado para este dia." : "Nada lançado neste dia."}</p>
        )}
      </section>
    </div>
  );
}
