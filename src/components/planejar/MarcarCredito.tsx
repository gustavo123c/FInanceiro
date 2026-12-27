"use client";

import { useState } from "react";
import { mudarFormaEmMassa } from "@/app/acoes-lancamentos";
import { useApp } from "@/components/app/contexto";
import { useAcao } from "@/components/ajustes/comum";
import { semQueda } from "@/lib/acao-cliente";
import { dataCurta } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";

export interface SemForma {
  id: string;
  data: string;
  descricao: string;
  valorCentavos: number;
}

const POR_VEZ = 12;

/** Gastos sem forma de pagamento: a pessoa marca os que foram no crédito, e eles entram na fatura. O saldo não muda. */
export function MarcarCredito({ gastos, hoje, aberto }: { gastos: SemForma[]; hoje: string; aberto: boolean }) {
  const { toast } = useApp();
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [quantos, setQuantos] = useState(POR_VEZ);
  const { pendente, rodar } = useAcao();
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const total = gastos.reduce((s, g) => s + (marcados.has(g.id) ? g.valorCentavos : 0), 0);

  function salvar() {
    const ids = [...marcados];
    rodar(
      () => mudarFormaEmMassa(ids, "credito"),
      undefined,
      () => {
        setMarcados(new Set());
        toast({
          mensagem: `${ids.length} ${ids.length === 1 ? "compra marcada" : "compras marcadas"} como crédito`,
          acao: {
            rotulo: "Desfazer",
            executar: async () => {
              if (!(await semQueda(() => mudarFormaEmMassa(ids, null))).ok) toast({ mensagem: "Não foi possível desfazer.", tipo: "erro" });
            },
          },
        });
      },
    );
  }

  return (
    <details className="dobra" open={aberto}>
      <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-medium">Marcar compras que foram no crédito</summary>
      <p className="text-texto-2 text-[14px] text-pretty">
        Estes gastos estão sem forma de pagamento. Marque os que foram no cartão para entrarem na fatura. O saldo não muda.
      </p>
      <ul className="divide-borda mt-2 divide-y">
        {gastos.slice(0, quantos).map((g) => (
          <li key={g.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-[15px]">
              <input type="checkbox" className="size-5 shrink-0 accent-(--marca)" checked={marcados.has(g.id)} onChange={() => alternar(g.id)} />
              <span className="min-w-0 flex-1 truncate">{g.descricao}</span>
              <span className="text-texto-3 shrink-0 text-[13px]">{dataCurta(g.data, hoje)}</span>
              <span className="valor shrink-0">{formatarBRL(g.valorCentavos)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2 pb-2">
        <button type="button" className="btn btn-primario" disabled={pendente || !marcados.size} onClick={salvar}>
          {marcados.size ? `Marcar ${marcados.size} · ${formatarBRL(total)}` : "Marcar como crédito"}
        </button>
        {gastos.length > quantos && (
          <button type="button" className="btn btn-fantasma" onClick={() => setQuantos(quantos + 24)}>
            Mostrar mais
          </button>
        )}
      </div>
    </details>
  );
}
