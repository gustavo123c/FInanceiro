"use client";

import { useState } from "react";
import { salvarCartao } from "@/app/acoes-ajustes";
import { OPCOES_DIA, useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";

/** Os dias de fechamento e vencimento, os mesmos de Ajustes. */
export function DiasDoCartao() {
  const { dados, podeEditar } = useApp();
  const p = dados.perfil;
  const [fecha, setFecha] = useState(p.cartao_dia_fechamento);
  const [vence, setVence] = useState(p.cartao_dia_vencimento);
  const { pendente, rodar } = useAcao();
  const campos = [
    ["Fecha no dia", fecha, setFecha],
    ["Vence no dia", vence, setVence],
  ] as const;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      {campos.map(([rotulo, v, set]) => (
        <label key={rotulo} className="block">
          <span className="rotulo block">{rotulo}</span>
          <select className="campo mt-1 w-36" value={v ?? ""} disabled={!podeEditar} onChange={(e) => set(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Não informar</option>
            {OPCOES_DIA.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button
        type="button"
        className="btn btn-primario"
        disabled={pendente || !podeEditar || (fecha === p.cartao_dia_fechamento && vence === p.cartao_dia_vencimento)}
        onClick={() => rodar(() => salvarCartao({ modo: p.modo_cartao, fechamento: fecha, vencimento: vence }), "Dias do cartão salvos")}
      >
        Salvar
      </button>
    </div>
  );
}
