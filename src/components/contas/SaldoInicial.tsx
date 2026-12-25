"use client";

import { useState, useTransition } from "react";
import { salvarSaldoInicial } from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { inicioDoMes } from "@/lib/financas/datas";
import { parseValorBR } from "@/lib/financas/dinheiro";
import type { ContaComSaldo } from "@/lib/tipos-app";
import { semQueda } from "@/lib/acao-cliente";

/** Quanto a conta tinha no começo de um dia. O site soma os lançamentos a partir dele. */
export function SaldoInicial({ conta, hoje, aberta, onFechar }: { conta: ContaComSaldo; hoje: string; aberta: boolean; onFechar: () => void }) {
  const { toast } = useApp();
  const { centavos, data: dataAtual } = conta.saldoInicial;
  const [texto, setTexto] = useState(dataAtual ? (Math.abs(centavos) / 100).toFixed(2).replace(".", ",") : "");
  const [negativo, setNegativo] = useState(centavos < 0);
  const [data, setData] = useState(dataAtual ?? inicioDoMes(hoje));
  const [salvando, iniciar] = useTransition();
  const valor = parseValorBR(texto);

  const salvar = (v: number, d: string | null, mensagem: string) =>
    iniciar(async () => {
      const r = await semQueda(() => salvarSaldoInicial(conta.id, v, d));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      toast({ mensagem });
      onFechar();
    });

  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Saldo inicial"
      rodape={
        <div className="flex flex-wrap justify-end gap-2">
          {dataAtual && (
            <button type="button" className="btn btn-fantasma mr-auto" disabled={salvando} onClick={() => salvar(0, null, "Saldo inicial removido")}>
              Remover
            </button>
          )}
          <button type="button" className="btn btn-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-saldo" className="btn btn-primario" disabled={salvando || valor === null || !data}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      }
    >
      <form
        id="form-saldo"
        className="space-y-4 px-5 pb-5 md:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (valor !== null && data) salvar(negativo ? -valor : valor, data, "Saldo inicial salvo");
        }}
      >
        <p className="text-texto-2 text-[14px]">Quanto {conta.nome} tinha no começo do dia. O que foi lançado antes dessa data não entra no saldo.</p>
        <label className="block">
          <span className="rotulo">Valor</span>
          <input autoFocus data-foco inputMode="decimal" className="campo mt-1" placeholder="0,00" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <label className="flex min-h-11 items-center gap-3 text-[14px]">
          <input type="checkbox" className="size-5 accent-[var(--marca)]" checked={negativo} onChange={(e) => setNegativo(e.target.checked)} />
          Estava negativo (devendo)
        </label>
        <label className="block">
          <span className="rotulo">No começo do dia</span>
          <input type="date" required className="campo mt-1" max={hoje} value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      </form>
    </Folha>
  );
}
