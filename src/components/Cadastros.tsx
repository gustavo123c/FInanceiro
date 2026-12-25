"use client";

import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Building2, Pencil, Plus, Search, UserRound, Users } from "lucide-react";
import { arquivarCadastro, salvarPessoa, salvarTitular, type DadosPessoa, type DadosTitular } from "@/app/acoes-cadastros";
import { documentoOculto, formatarDocumento } from "@/lib/financas/documento";
import { normalizar } from "@/lib/financas/texto";
import type { TipoPessoa } from "@/lib/tipos-app";
import { Folha } from "@/components/ui/Folha";
import { Secao, useAcao } from "@/components/ajustes/comum";
import { BotaoDocumentos } from "@/components/app/Anexos";
import { useApp } from "@/components/app/contexto";

export interface TitularCadastro {
  id: string;
  nome: string;
  tipo: "pf" | "pj";
  documento: string | null;
  arquivado: boolean;
  contas: string[];
}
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

function Acoes({ tabela, item, onEditar }: { tabela: "titulares" | "pessoas"; item: { id: string; nome: string; arquivado: boolean }; onEditar: () => void }) {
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

function Rodape({ form, pendente, onFechar }: { form: string; pendente: boolean; onFechar: () => void }) {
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

const Campo = ({ rotulo, opcional, children }: { rotulo: string; opcional?: boolean; children: React.ReactNode }) => (
  <label className="block">
    <span className="rotulo">
      {rotulo} {opcional && <span className="text-texto-3 font-normal">(opcional)</span>}
    </span>
    {children}
  </label>
);

export function SecaoTitulares({ titulares }: { titulares: TitularCadastro[] }) {
  const { podeEditar } = useApp();
  const [ed, setEd] = useState<DadosTitular | null>(null);
  const { pendente, rodar } = useAcao();
  const novo = () => setEd({ nome: "", tipo: "pj", documento: "" });
  return (
    <Secao
      id="titulares"
      titulo="Empresas e titulares"
      descricao="Quem é dono de cada conta bancária: uma empresa (PJ) ou uma pessoa (PF)."
      acao={
        podeEditar && (
          <button type="button" className="btn btn-secundario btn-sm" onClick={novo}>
            <Plus className="size-4" aria-hidden /> Novo titular
          </button>
        )
      }
    >
      {titulares.length === 0 ? (
        <div className="vazio py-6">
          <span className="vazio-icone">
            <Building2 className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nenhum titular</p>
          <p className="text-texto-2 text-[13px]">Cadastre a empresa e ligue as contas a ela para filtrar o painel por titular.</p>
        </div>
      ) : (
        <ul className="divide-borda divide-y">
          {titulares.map((t) => (
            <li key={t.id} className="flex items-center gap-x-3 py-3">
              {t.tipo === "pj" ? (
                <Building2 className="text-texto-3 size-5 shrink-0" aria-hidden />
              ) : (
                <UserRound className="text-texto-3 size-5 shrink-0" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[14px] font-medium ${t.arquivado ? "text-texto-3" : ""}`}>{t.nome}</span>
                <span className="text-texto-3 block text-[12.5px]">
                  {[t.tipo === "pj" ? "Empresa" : "Pessoa física", documentoOculto(t.documento), t.contas.length ? t.contas.join(", ") : "Nenhuma conta ligada"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {t.arquivado && <span className="selo">Arquivado</span>}
              <Acoes tabela="titulares" item={t} onEditar={() => setEd({ id: t.id, nome: t.nome, tipo: t.tipo, documento: formatarDocumento(t.documento) })} />
            </li>
          ))}
        </ul>
      )}
      <Folha
        aberta={!!ed}
        onFechar={() => setEd(null)}
        titulo={ed?.id ? "Editar titular" : "Novo titular"}
        rodape={<Rodape form="form-titular" pendente={pendente} onFechar={() => setEd(null)} />}
      >
        {ed && (
          <form
            id="form-titular"
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => salvarTitular(ed),
                "Titular salvo",
                () => setEd(null),
              );
            }}
          >
            <Campo rotulo="Tipo">
              <select className="campo mt-1" value={ed.tipo} onChange={(e) => setEd({ ...ed, tipo: e.target.value as "pf" | "pj" })}>
                <option value="pj">Empresa (PJ)</option>
                <option value="pf">Pessoa física (PF)</option>
              </select>
            </Campo>
            <Campo rotulo="Nome">
              <input
                className="campo mt-1"
                autoFocus
                data-foco
                required
                maxLength={80}
                value={ed.nome}
                onChange={(e) => setEd({ ...ed, nome: e.target.value })}
              />
            </Campo>
            <Campo rotulo={ed.tipo === "pj" ? "CNPJ" : "CPF"} opcional>
              <input
                className="campo mt-1"
                autoComplete="off"
                maxLength={20}
                value={ed.documento}
                placeholder={ed.tipo === "pj" ? "00.000.000/0000-00" : "000.000.000-00"}
                onChange={(e) => setEd({ ...ed, documento: e.target.value })}
              />
            </Campo>
          </form>
        )}
      </Folha>
    </Secao>
  );
}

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
