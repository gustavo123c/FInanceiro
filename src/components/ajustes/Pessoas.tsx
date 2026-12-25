"use client";

import { useState } from "react";
import { Merge, Pencil } from "lucide-react";
import { juntarPessoas, renomearPessoa } from "@/app/acoes-ajustes";
import { Folha } from "@/components/ui/Folha";
import { Secao, useAcao } from "./comum";

// ---------------------------------------------------------------- pessoas
export interface PessoaAjustes {
  id: string;
  nome: string;
  lancamentos: number;
}

export function SecaoPessoas({ pessoas }: { pessoas: PessoaAjustes[] }) {
  const [ed, setEd] = useState<{ p: PessoaAjustes; nome: string } | null>(null);
  const [juntar, setJuntar] = useState<{ p: PessoaAjustes; destino: string } | null>(null);
  const { pendente, rodar } = useAcao();
  return (
    <Secao id="pessoas" titulo="Pessoas" descricao="Quem aparece nos seus Pix e reembolsos. Junte nomes repetidos (ex.: “Caio” e “Caio Henrique”).">
      {pessoas.length === 0 ? (
        <p className="text-texto-2 text-[14px]">Ninguém ainda. Pessoas aparecem aqui quando você lança algo com “Pessoa”.</p>
      ) : (
        <ul className="-mx-2 grid gap-x-4 sm:grid-cols-2">
          {pessoas.map((p) => (
            <li key={p.id} className="hover:bg-superficie-2 flex items-center gap-3 rounded-lg px-2 py-1.5">
              <span className="bg-superficie-3 grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold">{p.nome.charAt(0)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{p.nome}</span>
                <span className="text-texto-3 block text-[12px]">
                  {p.lancamentos} {p.lancamentos === 1 ? "lançamento" : "lançamentos"}
                </span>
              </span>
              <button
                type="button"
                className="btn btn-fantasma btn-icone size-8"
                aria-label={`Renomear ${p.nome}`}
                data-dica="Renomear"
                onClick={() => setEd({ p, nome: p.nome })}
              >
                <Pencil className="size-4" />
              </button>
              {pessoas.length > 1 && (
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-8"
                  aria-label={`Juntar ${p.nome}`}
                  data-dica="Juntar"
                  onClick={() => setJuntar({ p, destino: "" })}
                >
                  <Merge className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Folha
        aberta={!!ed}
        onFechar={() => setEd(null)}
        titulo="Renomear pessoa"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setEd(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primario"
              disabled={pendente || !ed?.nome.trim()}
              onClick={() =>
                ed &&
                rodar(
                  () => renomearPessoa(ed.p.id, ed.nome),
                  "Nome atualizado",
                  () => setEd(null),
                )
              }
            >
              Salvar
            </button>
          </div>
        }
      >
        {ed && (
          <div className="px-5 pb-5 md:px-6">
            <label className="block">
              <span className="rotulo">Nome</span>
              <input autoFocus data-foco className="campo mt-1" value={ed.nome} maxLength={60} onChange={(e) => setEd({ ...ed, nome: e.target.value })} />
            </label>
          </div>
        )}
      </Folha>
      <Folha
        aberta={!!juntar}
        onFechar={() => setJuntar(null)}
        titulo={`Juntar “${juntar?.p.nome ?? ""}”`}
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setJuntar(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primario"
              disabled={pendente || !juntar?.destino}
              onClick={() =>
                juntar &&
                rodar(
                  () => juntarPessoas(juntar.p.id, juntar.destino),
                  "Pessoas juntadas",
                  () => setJuntar(null),
                )
              }
            >
              Juntar
            </button>
          </div>
        }
      >
        {juntar && (
          <div className="space-y-3 px-5 pb-5 md:px-6">
            <p className="text-texto-2 text-[14px]">
              Os lançamentos de <b className="text-texto">{juntar.p.nome}</b> passam para a pessoa escolhida.
            </p>
            <select className="campo" value={juntar.destino} onChange={(e) => setJuntar({ ...juntar, destino: e.target.value })} aria-label="Juntar com">
              <option value="">É a mesma pessoa que…</option>
              {pessoas
                .filter((x) => x.id !== juntar.p.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
            </select>
          </div>
        )}
      </Folha>
    </Secao>
  );
}
