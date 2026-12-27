"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { salvarCategoria } from "@/app/acoes-ajustes";
import { useAcao } from "@/components/ajustes/comum";
import { CORES_CATEGORIA } from "@/components/Icone";
import { capitalizar } from "@/lib/financas/texto";
import { CATEGORIAS_COMUNS } from "@/lib/financas/categorias-lista";

/** Cria uma categoria sem sair do lançamento. Cor e ícone vêm prontos; dá para trocar em Ajustes. */
export function useCriarCategoria(total: number, onCriada: (id: string) => void) {
  const { pendente, rodar } = useAcao();
  const criar = (nome: string) => {
    const pronta = CATEGORIAS_COMUNS.find((c) => c.nome === nome);
    rodar(
      async () => {
        const r = await salvarCategoria({ nome, cor: pronta?.cor ?? CORES_CATEGORIA[total % 8], icone: pronta?.icone ?? "circle-ellipsis" });
        if (r.ok) onCriada(r.id);
        return r;
      },
      `Categoria “${capitalizar(nome)}” criada`,
    );
  };
  return { criando: pendente, criar };
}

export function NovaCategoria({ total, onCriada }: { total: number; onCriada: (id: string) => void }) {
  const [nome, setNome] = useState<string | null>(null);
  const { criando, criar } = useCriarCategoria(total, onCriada);
  if (nome === null)
    return (
      <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setNome("")}>
        <Plus className="size-4" aria-hidden /> Nova categoria
      </button>
    );
  const salvar = () => nome.trim() && !criando && criar(nome.trim());
  return (
    <div className="flex w-full items-center gap-2">
      <input
        autoFocus
        className="campo min-w-0 flex-1"
        aria-label="Nome da nova categoria"
        placeholder="Ex.: Viagem"
        value={nome}
        maxLength={60}
        autoComplete="off"
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // O Enter aqui cria a categoria; sem isto, ele salvaria o lançamento.
          e.preventDefault();
          salvar();
        }}
      />
      <button type="button" className="btn btn-secundario shrink-0" disabled={criando || !nome.trim()} onClick={salvar}>
        {criando ? "Criando…" : "Criar"}
      </button>
    </div>
  );
}
