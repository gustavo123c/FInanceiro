"use client";

import { useMemo, useState } from "react";
import { Plus, Search, Users } from "lucide-react";
import { salvarPessoa, type DadosPessoa } from "@/app/acoes-cadastros";
import { documentoOculto, formatarDocumento } from "@/lib/financas/documento";
import { normalizar } from "@/lib/financas/texto";
import type { TipoPessoa } from "@/lib/tipos-app";
import { Folha } from "@/components/ui/Folha";
import { Secao, useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { Acoes, Campo, Rodape } from "./pecas";

export interface PessoaCadastro {
  id: string;
  nome: string;
  tipo: TipoPessoa;
  documento: string | null;
  email: string | null;
  telefone: string | null;
  arquivado: boolean;
}

export const TIPO_PESSOA: Record<TipoPessoa, string> = { cliente: "Cliente", fornecedor: "Fornecedor", ambos: "Cliente e fornecedor", outro: "Outra pessoa" };

type Aba = "todos" | "cliente" | "fornecedor";
const daAba = (p: PessoaCadastro, aba: Aba) => aba === "todos" || p.tipo === aba || p.tipo === "ambos";

export function SecaoClientesFornecedores({ pessoas }: { pessoas: PessoaCadastro[] }) {
  const { podeEditar } = useApp();
  const [aba, setAba] = useState<Aba>("todos");
  const [busca, setBusca] = useState("");
  const [arquivadas, setArquivadas] = useState(false);
  const [ed, setEd] = useState<DadosPessoa | null>(null);
  const { pendente, rodar } = useAcao();
  const lista = useMemo(() => {
    const q = normalizar(busca);
    const doc = busca.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    return pessoas.filter(
      (p) =>
        p.arquivado === arquivadas &&
        daAba(p, aba) &&
        (!busca.trim() ||
          normalizar(p.nome).includes(q) ||
          (doc.length >= 3 && !!p.documento?.includes(doc)) ||
          !!p.email?.toLowerCase().includes(busca.trim().toLowerCase())),
    );
  }, [pessoas, aba, busca, arquivadas]);
  const nArquivadas = pessoas.filter((p) => p.arquivado).length;

  return (
    <Secao
      aberta
      id="pessoas"
      titulo="Clientes e fornecedores"
      descricao="Quem paga você e quem você paga. Nomes usados nos lançamentos aparecem aqui sozinhos."
      acao={
        podeEditar && (
          <button
            type="button"
            className="btn btn-secundario btn-sm"
            onClick={() => setEd({ nome: "", tipo: aba === "todos" ? "fornecedor" : aba, documento: "", email: "", telefone: "" })}
          >
            <Plus className="size-4" aria-hidden /> Novo cadastro
          </button>
        )
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(
          [
            ["todos", "Todos"],
            ["cliente", "Clientes"],
            ["fornecedor", "Fornecedores"],
          ] as const
        ).map(([v, r]) => (
          <button key={v} type="button" className="chip" aria-pressed={aba === v} onClick={() => setAba(v)}>
            {r}
          </button>
        ))}
        {nArquivadas > 0 && (
          <button type="button" className="chip" aria-pressed={arquivadas} onClick={() => setArquivadas(!arquivadas)}>
            Arquivados ({nArquivadas})
          </button>
        )}
        <label className="relative w-full sm:ml-auto sm:w-64">
          <span className="sr-only">Buscar por nome, documento ou e-mail</span>
          <Search className="text-texto-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <input type="search" className="campo pl-9" placeholder="Nome, documento ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
      </div>
      {lista.length === 0 ? (
        <div className="vazio py-6">
          <span className="vazio-icone">
            <Users className="size-5" aria-hidden />
          </span>
          <p className="font-medium">{pessoas.length ? "Ninguém com esse filtro" : "Nenhum cliente ou fornecedor"}</p>
        </div>
      ) : (
        <ul className="divide-borda divide-y">
          {lista.map((p) => (
            <li key={p.id} className="flex items-center gap-x-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{p.nome}</span>
                <span className="text-texto-3 block text-[12.5px] break-words">
                  {[TIPO_PESSOA[p.tipo], documentoOculto(p.documento), p.email, p.telefone].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Acoes
                tabela="pessoas"
                item={p}
                onEditar={() =>
                  setEd({ id: p.id, nome: p.nome, tipo: p.tipo, documento: formatarDocumento(p.documento), email: p.email ?? "", telefone: p.telefone ?? "" })
                }
              />
            </li>
          ))}
        </ul>
      )}
      <Folha
        aberta={!!ed}
        onFechar={() => setEd(null)}
        titulo={ed?.id ? "Editar cadastro" : "Novo cliente ou fornecedor"}
        rodape={<Rodape form="form-pessoa" pendente={pendente} onFechar={() => setEd(null)} />}
      >
        {ed && (
          <form
            id="form-pessoa"
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => salvarPessoa(ed),
                "Cadastro salvo",
                () => setEd(null),
              );
            }}
          >
            <Campo rotulo="Nome">
              <input
                className="campo mt-1"
                autoFocus
                data-foco
                required
                maxLength={60}
                value={ed.nome}
                onChange={(e) => setEd({ ...ed, nome: e.target.value })}
              />
            </Campo>
            <Campo rotulo="É">
              <select className="campo mt-1" value={ed.tipo} onChange={(e) => setEd({ ...ed, tipo: e.target.value as TipoPessoa })}>
                {Object.entries(TIPO_PESSOA).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="CPF ou CNPJ" opcional>
              <input
                className="campo mt-1"
                autoComplete="off"
                maxLength={20}
                value={ed.documento}
                onChange={(e) => setEd({ ...ed, documento: e.target.value })}
              />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="E-mail" opcional>
                <input
                  type="email"
                  className="campo mt-1"
                  autoComplete="off"
                  maxLength={120}
                  value={ed.email}
                  onChange={(e) => setEd({ ...ed, email: e.target.value })}
                />
              </Campo>
              <Campo rotulo="Telefone" opcional>
                <input
                  type="tel"
                  className="campo mt-1"
                  autoComplete="off"
                  maxLength={30}
                  value={ed.telefone}
                  onChange={(e) => setEd({ ...ed, telefone: e.target.value })}
                />
              </Campo>
            </div>
          </form>
        )}
      </Folha>
    </Secao>
  );
}
