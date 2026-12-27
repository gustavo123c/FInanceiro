"use client";

import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { arquivarCadastro } from "@/app/acoes-cadastros";
import { useAcao } from "@/components/ajustes/comum";
import { BotaoDocumentos } from "@/components/app/Anexos";
import { useApp } from "@/components/app/contexto";

export function Acoes({
  tabela,
  item,
  onEditar,
}: {
  tabela: "titulares" | "pessoas";
  item: { id: string; nome: string; arquivado: boolean };
  onEditar: () => void;
}) {
  const { podeEditar } = useApp();
  const { pendente, rodar } = useAcao();
  return (
    <span className="-mr-3 flex shrink-0 items-center md:mr-0">
      <BotaoDocumentos vinculo={{ tipo: tabela === "titulares" ? "titular" : "pessoa", id: item.id }} nome={item.nome} />
      {podeEditar && !item.arquivado && (
        <button type="button" className="btn btn-fantasma btn-icone size-11 md:size-8" aria-label={`Editar ${item.nome}`} data-dica="Editar" onClick={onEditar}>
          <Pencil className="size-4" />
        </button>
      )}
      {podeEditar && (
        <button
          type="button"
          className="btn btn-fantasma btn-icone size-11 md:size-8"
          aria-label={`${item.arquivado ? "Reativar" : "Arquivar"} ${item.nome}`}
          data-dica={item.arquivado ? "Reativar" : "Arquivar"}
          disabled={pendente}
          onClick={() =>
            rodar(() => arquivarCadastro(tabela, item.id, !item.arquivado), `${item.nome}: cadastro ${item.arquivado ? "reativado" : "arquivado"}`)
          }
        >
          {item.arquivado ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
        </button>
      )}
    </span>
  );
}

export function Rodape({ form, pendente, onFechar }: { form: string; pendente: boolean; onFechar: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className="btn btn-secundario" onClick={onFechar}>
        Cancelar
      </button>
      <button type="submit" form={form} className="btn btn-primario" disabled={pendente}>
        {pendente ? "Salvando…" : "Salvar"}
      </button>
    </div>
  );
}

export const Campo = ({ rotulo, opcional, children }: { rotulo: string; opcional?: boolean; children: React.ReactNode }) => (
  <label className="block">
    <span className="rotulo">
      {rotulo} {opcional && <span className="text-texto-3 font-normal">(opcional)</span>}
    </span>
    {children}
  </label>
);
