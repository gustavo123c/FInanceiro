"use client";

import { useState } from "react";
import { moverCofrinho } from "@/app/acoes-cofrinhos";
import { useAcao } from "@/components/ajustes/comum";
import { CampoValor } from "@/components/app/CamposLancamento";
import { Folha } from "@/components/ui/Folha";
import type { Cofrinho } from "@/lib/financas/cofrinhos";

/** Pôr ou tirar dinheiro de um cofrinho. */
export function MoverCofrinho({ aberto, cofrinho, tirar, onFechar }: { aberto: boolean; cofrinho: Cofrinho | null; tirar: boolean; onFechar: () => void }) {
  const [valor, setValor] = useState(0);
  // Um código por abertura da janela: tocar duas vezes em Salvar guarda uma vez só.
  const [envioId, setEnvioId] = useState("");
  const [antes, setAntes] = useState(false);
  const { pendente, rodar } = useAcao();
  if (antes !== aberto) {
    setAntes(aberto);
    if (aberto) {
      setValor(0);
      setEnvioId(crypto.randomUUID());
    }
  }
  const nome = cofrinho?.nome ?? "";
  return (
    <Folha
      aberta={aberto}
      onFechar={onFechar}
      titulo={tirar ? `Retirar de ${nome}` : `Guardar em ${nome}`}
      rodape={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-mover" className="btn btn-primario" disabled={pendente || !valor}>
            {tirar ? "Retirar" : "Guardar"}
          </button>
        </div>
      }
    >
      <form
        id="form-mover"
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (cofrinho)
            rodar(
              () => moverCofrinho({ id: cofrinho.id, valorCentavos: valor, tirar, envioId }),
              (r: { mensagem: string }) => r.mensagem,
              onFechar,
            );
        }}
      >
        <CampoValor valor={valor} onValor={setValor} autoFoco />
        <p className="text-texto-2 text-[14px] text-pretty">
          {tirar
            ? "O valor volta para o saldo do mês como entrada, com a data de hoje."
            : "O valor sai do saldo do mês como investido, com a data de hoje. O site só anota: mover o dinheiro no banco é com você."}
        </p>
      </form>
    </Folha>
  );
}
