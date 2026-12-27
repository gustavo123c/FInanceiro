"use client";

import { useState } from "react";
import Link from "next/link";
import { formatarData, prazo } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { simularCorte, type BaseDoPlano } from "@/lib/financas/plano";

const CORTES = [0, 10, 20, 30, 40, 50];

export function PlanoParaOAzul({
  base,
  saldo,
  doMes,
  hoje,
  sugerido,
}: {
  base: BaseDoPlano;
  saldo: number;
  doMes: boolean;
  hoje: string;
  sugerido: number | null;
}) {
  const inicio = CORTES.find((c) => c >= (sugerido ?? 20)) ?? 20;
  const [corte, setCorte] = useState(inicio || 10);
  const s = simularCorte(base, saldo, corte / 100, hoje);
  const semCorte = simularCorte(base, saldo, 0, hoje);
  const vermelho = saldo < 0;
  const valor = (c: number) => <b className="valor font-semibold whitespace-nowrap">{formatarBRL(c)}</b>;
  return (
    <>
      <section className="painel" aria-labelledby="titulo-agora">
        <h2 id="titulo-agora" className="titulo-secao">
          Onde você está
        </h2>
        <p className={`valor mt-2 text-[36px] leading-tight font-semibold tracking-tight ${vermelho ? "text-perigo" : ""}`}>{formatarBRL(saldo)}</p>
        <p className="text-texto-2 text-[14px]">{doMes ? "é o saldo deste mês" : "é o saldo das suas contas"}</p>
        <p className="mt-3 text-[16px] text-pretty">
          {!vermelho
            ? "Você está no azul. Veja abaixo quanto sobraria a mais com pequenos cortes."
            : semCorte.volta
              ? `Gastando como hoje, o saldo volta a ficar positivo em ${formatarData(semCorte.volta)}.`
              : "Gastando como hoje, o saldo não volta a ficar positivo."}
        </p>
      </section>

      {base.cortaveis.length > 0 ? (
        <section className="painel" aria-labelledby="titulo-corte">
          <h2 id="titulo-corte" className="titulo-secao">
            Quanto dá para cortar?
          </h2>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tamanho do corte">
            {CORTES.slice(1).map((c) => (
              <button key={c} type="button" className="chip" aria-pressed={corte === c} data-ativo={corte === c} onClick={() => setCorte(c)}>
                {c}%
              </button>
            ))}
          </div>
          <div aria-live="polite" className="mt-4 space-y-2 text-[17px] text-pretty">
            <p>
              Gaste até {valor(s.porSemana)} por semana no dia a dia, fora as contas fixas. São {valor(s.economiaPorMes)} a menos por mês.
            </p>
            {vermelho && (
              <p>
                {s.volta ? (
                  <>
                    O saldo volta ao azul em <b className="text-entrada font-semibold">{formatarData(s.volta)}</b>, {prazo(s.volta, hoje)}.
                  </>
                ) : (
                  <span className="text-perigo">Só este corte não basta: ainda faltariam {valor(Math.max(0, -s.sobraPorMes))} por mês.</span>
                )}
              </p>
            )}
            {!vermelho && (
              <p>
                {s.sobraPorMes >= 0 ? (
                  <>Sobrariam {valor(s.sobraPorMes)} por mês.</>
                ) : (
                  <>Ainda faltariam {valor(-s.sobraPorMes)} por mês: gasta-se mais do que entra.</>
                )}
              </p>
            )}
          </div>

          <h3 className="rotulo mt-6">Por mês, em cada categoria</h3>
          <ul className="divide-borda mt-1 divide-y">
            {base.cortaveis.slice(0, 6).map((c) => (
              <li key={c.categoria} className="flex min-h-12 items-center gap-3 py-2 text-[15px]">
                <span className="min-w-0 flex-1 truncate">{c.categoria}</span>
                <span className="valor text-texto-3 shrink-0 text-[13px] line-through" aria-label={`de ${formatarBRL(c.porMes)}`}>
                  {formatarBRL(c.porMes)}
                </span>
                <span className="valor w-[7.5rem] shrink-0 text-right font-medium" aria-label={`para ${formatarBRL(Math.round(c.porMes * (1 - corte / 100)))}`}>
                  {formatarBRL(Math.round(c.porMes * (1 - corte / 100)))}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/ajustes#metas" className="mt-2 inline-flex min-h-11 items-center text-[14px] font-medium underline underline-offset-4">
            Pôr um limite numa categoria
          </Link>
        </section>
      ) : (
        <p className="painel text-texto-2 text-[15px]">
          Os seus gastos são quase todos fixos ou estão sem categoria.{" "}
          <Link href="/transacoes" className="underline">
            Escolha a categoria dos lançamentos
          </Link>{" "}
          para ver onde dá para cortar.
        </p>
      )}

      <p className="text-texto-3 text-[13px] text-pretty">
        A conta usa a média dos seus últimos {base.dias} dias e supõe que você continue recebendo {formatarBRL(Math.round(base.rendaPorDia * 30.44))} por mês.
        Moradia, saúde, educação e contas fixas ficam fora do corte. O que você investe não entra.{" "}
        {base.dias < 30 && "Com menos de um mês de lançamentos, o resultado ainda pode mudar bastante."}
      </p>
    </>
  );
}
