"use client";

import { useState } from "react";
import { ligarContaDoBanco } from "@/app/acoes-bancos";
import { useAcao } from "@/components/ajustes/comum";
import type { ContaDaConexao } from "./tipos";

/** Liga uma conta do banco a uma conta do Saldo, nova ou que já existe. */
export function FormLigar({
  conexaoId,
  conta,
  livres,
  onFechar,
}: {
  conexaoId: string;
  conta: ContaDaConexao;
  livres: { id: string; nome: string }[];
  onFechar: () => void;
}) {
  const { pendente, rodar } = useAcao();
  const [destino, setDestino] = useState("");
  return (
    <form
      className="space-y-4 px-5 pb-5 md:px-6"
      onSubmit={(e) => {
        e.preventDefault();
        rodar(
          () => ligarContaDoBanco(conexaoId, conta.id, destino || null),
          (r) =>
            r.porCompra
              ? "Cartão ligado. Cada compra passa a contar, e a fatura não conta de novo. Agora sincronize"
              : "Conta ligada. Sincronize para trazer as transações",
          onFechar,
        );
      }}
    >
      <p className="text-[14px]">
        As transações de {conta.nome}
        {conta.final && ` final ${conta.final}`} vão para:
      </p>
      <label className="block">
        <span className="rotulo">Conta do Saldo</span>
        <select className="campo mt-1" value={destino} onChange={(e) => setDestino(e.target.value)}>
          <option value="">Criar uma conta nova</option>
          {livres.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
            </option>
          ))}
        </select>
      </label>
      {conta.tipo === "cartao" && (
        <p className="text-texto-2 text-[13px]">
          Seus gastos passam a contar cada compra do cartão. O pagamento da fatura não conta de novo. Dá para mudar em Ajustes.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-secundario" onClick={onFechar}>
          Voltar
        </button>
        <button className="btn btn-primario" disabled={pendente}>
          {pendente ? "Ligando…" : "Ligar conta"}
        </button>
      </div>
    </form>
  );
}
