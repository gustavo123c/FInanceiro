"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { rotuloDiaLongo } from "@/lib/financas/periodo";
import { comCompra, pontoMaisBaixo, type DiaHorizonte } from "@/lib/financas/horizonte";
import { ComoFunciona, Dobra } from "@/components/ui/Dobra";
import { GraficoHorizonte } from "@/components/graficos/GraficoHorizonte";

const PARCELAS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
const digitado = (c: number) => (c ? formatarBRL(c).replace("R$ ", "") : "");

/** Os próximos dias do dinheiro e o teste "e se eu comprar?". Nada do que se digita aqui é salvo. */
export function Horizonte({ dias, origem, gastoPorDia }: { dias: DiaHorizonte[]; origem: "contas" | "mes"; gastoPorDia: number }) {
  const [alcance, setAlcance] = useState(30);
  const [valor, setValor] = useState(0);
  const [parcelas, setParcelas] = useState(1);
  const ids = { valor: useId(), parcelas: useId() };
  const hoje = dias[0].data;
  const vistos = dias.slice(0, alcance + 1);
  const compra = valor > 0 ? comCompra(vistos, valor, parcelas) : null;
  const agora = pontoMaisBaixo(vistos);
  const depois = compra && pontoMaisBaixo(compra);
  const dia = (iso: string) =>
    rotuloDiaLongo(iso, hoje)
      .split(", ")
      .at(-1)!
      .replace(/ de \d{4}$/, "")
      .replace(/\.$/, "");
  const quando = (iso: string) => (iso === hoje ? "hoje" : `em ${dia(iso)}`);
  const aperto = (iso: string) => (iso === hoje ? "O dia mais apertado é hoje:" : `No dia mais apertado, ${dia(iso)},`);

  return (
    <Dobra
      titulo="Próximos dias"
      valor={vistos[0].saldo < 0 ? "Já no vermelho" : agora.negativo ? `Dá até ${dia(agora.negativo.data)}` : "O dinheiro dá"}
      tom={agora.negativo ? "text-perigo" : ""}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div role="group" aria-label="Até quando" className="order-last flex gap-1.5">
          {[30, 90].map((n) => (
            <button key={n} type="button" className="chip" aria-pressed={alcance === n} data-ativo={alcance === n} onClick={() => setAlcance(n)}>
              {n} dias
            </button>
          ))}
        </div>
        <p className="text-[16px] text-pretty">
          {vistos[0].saldo < 0 ? (
            <>
              O saldo já está negativo em <b className="valor text-perigo font-semibold">{formatarBRL(-vistos[0].saldo)}</b>.
            </>
          ) : agora.negativo ? (
            <>
              O dinheiro acaba <b className="text-perigo font-semibold">{quando(agora.negativo.data)}</b>.
            </>
          ) : (
            <>
              O dinheiro dá. {aperto(agora.menor.data)} sobram <b className="valor font-semibold">{formatarBRL(agora.menor.saldo)}</b>.
            </>
          )}
        </p>
      </div>

      <div className="mt-4">
        <GraficoHorizonte dias={vistos} compra={compra} />
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <label htmlFor={ids.valor} className="rotulo">
          E se eu comprar algo de
        </label>
        <label htmlFor={ids.parcelas} className="rotulo">
          Pagando
        </label>
        <div className="relative mt-1">
          <span className="text-texto-3 pointer-events-none absolute inset-y-0 left-3 flex items-center" aria-hidden>
            R$
          </span>
          <input
            id={ids.valor}
            className="campo valor pl-10"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0,00"
            value={digitado(valor)}
            onChange={(e) => setValor(Number(e.target.value.replace(/\D/g, "").slice(0, 10) || 0))}
          />
        </div>
        <select id={ids.parcelas} className="campo mt-1 w-auto" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
          {PARCELAS.map((n) => (
            <option key={n} value={n}>
              {n === 1 ? "À vista" : `Em ${n} vezes`}
            </option>
          ))}
        </select>
      </div>
      <p aria-live="polite" className="mt-3 min-h-[1.5em] text-[14px] text-pretty">
        {!depois ? null : depois.negativo ? (
          <>
            Não cabe. O dinheiro acaba <b className="text-perigo font-semibold">{quando(depois.negativo.data)}</b>, e chega a faltar{" "}
            <b className="valor font-semibold">{formatarBRL(-depois.menor.saldo)}</b>.
          </>
        ) : (
          <>
            <b className="text-entrada font-semibold">Cabe.</b> {aperto(depois.menor.data)} ainda sobram{" "}
            <b className="valor font-semibold">{formatarBRL(depois.menor.saldo)}</b>.
          </>
        )}
      </p>
      <ComoFunciona>
        Parte {origem === "contas" ? "do saldo das suas contas" : "do saldo deste mês"}, com as contas em aberto e as contas fixas
        {gastoPorDia > 0 && (
          <>
            , mais <span className="valor">{formatarBRL(gastoPorDia)}</span> por dia de outros gastos, a sua média
          </>
        )}
        . Dinheiro que ainda vai entrar só conta se já estiver lançado. O que você testa aqui não é salvo.
      </ComoFunciona>
      <p className="flex flex-wrap gap-x-5">
        {agora.negativo && (
          <Link href="/plano" className="inline-flex min-h-11 items-center text-[14px] font-medium underline underline-offset-4">
            Montar um plano
          </Link>
        )}
        <Link href="/calendario" className="inline-flex min-h-11 items-center text-[14px] font-medium underline underline-offset-4">
          Ver dia a dia
        </Link>
      </p>
    </Dobra>
  );
}
