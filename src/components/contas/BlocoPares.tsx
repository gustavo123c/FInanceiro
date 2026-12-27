"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { conciliarPares, reabrirItens, rejeitarSugestao, voltarSugestao } from "@/app/acoes-contas";
import { LinhaPar } from "./LinhaPar";
import { Bloco, PAGINA, plural, VerMais } from "./PecasConciliacao";
import { useApp } from "@/components/app/contexto";
import type { Rodar } from "./rodar";
import type { ParNaTela } from "./separar";
import type { Par } from "@/lib/financas/conciliacao";

/** Movimentações do banco que parecem ser um lançamento que já existe. */
export function BlocoPares({ pares, ocupado, rodar }: { pares: ParNaTela[]; ocupado: boolean; rodar: Rodar }) {
  const { podeEditar, toast } = useApp();
  const [limite, setLimite] = useState(PAGINA);
  if (!pares.length) return null;
  const certos = pares.map((p) => p.par).filter((p) => p.certeza);

  const confirmar = (lista: Par[]) =>
    rodar(
      () => conciliarPares(lista.map(({ item, transacao }) => ({ item, transacao }))),
      () => {
        toast({
          mensagem: plural(lista.length, "lançamento conferido", "lançamentos conferidos"),
          // Conta em aberto que virou paga volta a ficar em aberto.
          acao: { rotulo: "Desfazer", executar: () => rodar(() => reabrirItens(lista.map((p) => p.item))) },
        });
      },
    );

  return (
    <Bloco
      titulo="Já está lançado?"
      descricao="Mesmo valor e data próxima. Confirme para marcar como conferido."
      acao={
        podeEditar &&
        certos.length > 0 && (
          <button type="button" className="btn btn-primario btn-sm" disabled={ocupado} onClick={() => confirmar(certos)}>
            <Check className="size-4" aria-hidden /> Confirmar{" "}
            {certos.length === pares.length ? (certos.length === 1 ? "" : `os ${certos.length}`) : `os ${certos.length} mais certos`}
          </button>
        )
      }
    >
      <ul className="divide-borda divide-y">
        {pares.slice(0, limite).map(({ par, item, lancamento }) => (
          <LinhaPar
            key={par.item}
            par={par}
            item={item}
            lancamento={lancamento}
            ocupado={ocupado}
            onConfirmar={() => confirmar([par])}
            onRecusar={() =>
              rodar(
                () => rejeitarSugestao(par.item, par.transacao),
                () =>
                  toast({
                    mensagem: "Sugestão recusada",
                    acao: { rotulo: "Desfazer", executar: () => rodar(() => voltarSugestao(par.item, par.transacao)) },
                  }),
              )
            }
          />
        ))}
      </ul>
      <VerMais total={pares.length} limite={limite} onMais={() => setLimite((n) => n + PAGINA)} />
    </Bloco>
  );
}
