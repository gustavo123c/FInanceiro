"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Building2, Pencil, Plus, Users } from "lucide-react";
import { arquivarAgrupador, salvarAgrupador, salvarEmpresa, type TabelaAgrupador } from "@/app/acoes-equipe";
import { PAPEIS } from "@/lib/atividade";
import { BotaoDocumentos } from "@/components/app/Anexos";
import { useApp } from "@/components/app/contexto";
import { PilhaAvatares } from "@/components/ui/Equipe";
import { LogoEmpresa } from "@/components/ui/Marca";
import { Secao, useAcao } from "./comum";

const PLURAL = { admin: "administradores", editor: "no financeiro", visualizador: "só para consulta" } as const;
const PLANOS: Record<string, string> = { gratuito: "Gratuito", equipe: "Equipe", empresa: "Empresa" };

export function SecaoEmpresa() {
  const { dados } = useApp();
  const e = dados.empresa;
  const ehAdmin = dados.papel === "admin";
  const [nome, setNome] = useState(e.nome);
  const [documento, setDocumento] = useState(e.documento ?? "");
  const [logo, setLogo] = useState(e.logo_url ?? "");
  const [moeda, setMoeda] = useState(e.moeda);
  const { pendente, rodar } = useAcao();
  const mudou = nome !== e.nome || documento !== (e.documento ?? "") || logo !== (e.logo_url ?? "") || moeda !== e.moeda;

  return (
    <Secao
      id="empresa"
      titulo="Empresa"
      descricao={ehAdmin ? "Identidade usada na navegação, nos relatórios e nas exportações." : "Só administradores alteram estes dados."}
      acao={
        <span className="selo" title="Plano de assinatura">
          Plano {PLANOS[e.plano_id] ?? e.plano_id}
        </span>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          rodar(() => salvarEmpresa({ nome, documento, logoUrl: logo, moeda }), "Dados da empresa salvos");
        }}
      >
        <fieldset disabled={!ehAdmin} className="grid grid-cols-1 gap-4 md:grid-cols-[auto_1fr]">
          <div className="flex items-start">
            <LogoEmpresa nome={nome || e.nome} logoUrl={logo.startsWith("https://") ? logo : null} tamanho={56} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="rotulo">Nome</span>
              <input className="campo" value={nome} onChange={(ev) => setNome(ev.target.value)} maxLength={80} required />
            </label>
            <label className="block space-y-1">
              <span className="rotulo">CNPJ (opcional)</span>
              <input
                className="campo font-mono"
                value={documento}
                onChange={(ev) => setDocumento(ev.target.value)}
                maxLength={20}
                placeholder="00.000.000/0001-00"
              />
            </label>
            <label className="block space-y-1">
              <span className="rotulo">Logo (endereço https)</span>
              <input className="campo" type="url" value={logo} onChange={(ev) => setLogo(ev.target.value)} placeholder="https://…/logo.png" />
            </label>
            <label className="block space-y-1">
              <span className="rotulo">Moeda</span>
              <select className="campo" value={moeda} onChange={(ev) => setMoeda(ev.target.value)}>
                <option value="BRL">Real (R$)</option>
                <option value="USD">Dólar (US$)</option>
                <option value="EUR">Euro (€)</option>
              </select>
            </label>
          </div>
        </fieldset>
        {ehAdmin && (
          <div className="flex justify-end">
            <button className="btn btn-primario btn-sm" disabled={pendente || !mudou}>
              {pendente ? "Salvando…" : "Salvar empresa"}
            </button>
          </div>
        )}
      </form>
    </Secao>
  );
}

export function SecaoEquipe() {
  const { dados, abrirCompartilhar } = useApp();
  const porPapel = (["admin", "editor", "visualizador"] as const).map((p) => [p, dados.equipe.filter((m) => m.papel === p).length] as const);
  return (
    <Secao
      id="equipe"
      titulo="Equipe e permissões"
      descricao="Quem acessa esta empresa e o que cada um pode fazer."
      acao={
        <button type="button" className="btn btn-secundario btn-sm" onClick={abrirCompartilhar}>
          <Users className="size-4" aria-hidden /> Gerenciar
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-4">
        <PilhaAvatares membros={dados.equipe} max={8} tamanho={30} />
        <div className="text-texto-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {porPapel.map(([p, n]) => (
            <span key={p}>
              <span className="valor text-texto">{n}</span> {n === 1 ? PAPEIS[p].rotulo.toLowerCase() : PLURAL[p]}
            </span>
          ))}
        </div>
      </div>
    </Secao>
  );
}

const AGRUPADORES = {
  empreendimentos: {
    id: "empreendimentos",
    titulo: "Empreendimentos",
    descricao: "Cada obra, imóvel ou projeto. Os relatórios mostram quanto entrou, quanto saiu e o resultado de cada um.",
    vazio: "Nenhum empreendimento",
    exemplos: "Exemplos: Residencial Vila Nova, Edifício Central, Loteamento Norte.",
    campo: "Nome do empreendimento",
    criado: "Empreendimento criado",
  },
  centros_custo: {
    id: "centros",
    titulo: "Centros de custo",
    descricao: "A área que gerou o gasto. Um lançamento pode ter empreendimento e centro de custo ao mesmo tempo.",
    vazio: "Nenhum centro de custo",
    exemplos: "Exemplos: Comercial, Marketing, Administrativo, Jurídico.",
    campo: "Nome do centro de custo",
    criado: "Centro de custo criado",
  },
} as const;

/** Cadastro de empreendimentos ou de centros de custo: criar, renomear, arquivar e reativar. */
export function SecaoAgrupador({ tabela }: { tabela: TabelaAgrupador }) {
  const { dados, podeEditar } = useApp();
  const t = AGRUPADORES[tabela];
  const lista = tabela === "empreendimentos" ? dados.empreendimentos : dados.centrosCusto;
  const ordenada = [...lista].sort((a, b) => Number(a.arquivado) - Number(b.arquivado));
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [editando, setEditando] = useState<{ id: string; nome: string; codigo: string } | null>(null);
  const { pendente, rodar } = useAcao();

  return (
    <Secao id={t.id} titulo={t.titulo} descricao={t.descricao}>
      {lista.length === 0 ? (
        <div className="vazio py-6">
          <span className="vazio-icone">
            <Building2 className="size-5" aria-hidden />
          </span>
          <p className="font-medium">{t.vazio}</p>
          <p className="text-texto-2 text-[13px]">{t.exemplos}</p>
        </div>
      ) : (
        <ul className="divide-borda border-borda mb-4 divide-y rounded-lg border">
          {ordenada.map((c) =>
            editando?.id === c.id ? (
              <li key={c.id} className="px-3 py-2">
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    rodar(
                      () => salvarAgrupador(tabela, editando),
                      "Alteração salva",
                      () => setEditando(null),
                    );
                  }}
                >
                  <input
                    className="campo w-24 font-mono"
                    value={editando.codigo}
                    onChange={(e) => setEditando({ ...editando, codigo: e.target.value })}
                    placeholder="Código"
                    maxLength={20}
                    aria-label={`Código de ${c.nome}`}
                  />
                  <input
                    className="campo min-w-40 flex-1"
                    value={editando.nome}
                    onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                    maxLength={60}
                    aria-label={`Nome de ${c.nome}`}
                    autoFocus
                  />
                  <button className="btn btn-primario" disabled={pendente || !editando.nome.trim()}>
                    Salvar
                  </button>
                  <button type="button" className="btn btn-fantasma" onClick={() => setEditando(null)}>
                    Cancelar
                  </button>
                </form>
              </li>
            ) : (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                {c.codigo && <span className="valor text-texto-3 w-16 shrink-0 truncate text-[12px]">{c.codigo}</span>}
                <span className={`min-w-0 flex-1 truncate text-[13.5px] ${c.arquivado ? "text-texto-3" : ""}`}>{c.nome}</span>
                {c.arquivado && <span className="selo">Arquivado</span>}
                {tabela === "empreendimentos" && <BotaoDocumentos vinculo={{ tipo: "empreendimento", id: c.id }} nome={c.nome} />}
                {podeEditar && !c.arquivado && (
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-11 md:size-8"
                    aria-label={`Editar ${c.nome}`}
                    data-dica="Editar"
                    disabled={pendente}
                    onClick={() => setEditando({ id: c.id, nome: c.nome, codigo: c.codigo ?? "" })}
                  >
                    <Pencil className="size-4" />
                  </button>
                )}
                {podeEditar && (
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-11 md:size-8"
                    aria-label={`${c.arquivado ? "Reativar" : "Arquivar"} ${c.nome}`}
                    data-dica={c.arquivado ? "Reativar" : "Arquivar"}
                    disabled={pendente}
                    onClick={() => rodar(() => arquivarAgrupador(tabela, c.id, !c.arquivado), `${c.nome} ${c.arquivado ? "reativado" : "arquivado"}`)}
                  >
                    {c.arquivado ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                  </button>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {podeEditar && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            rodar(
              () => salvarAgrupador(tabela, { nome, codigo }),
              t.criado,
              () => {
                setNome("");
                setCodigo("");
              },
            );
          }}
        >
          <input
            className="campo w-24 font-mono"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="Código"
            maxLength={20}
            aria-label="Código (opcional)"
          />
          <input
            className="campo min-w-40 flex-1"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder={t.campo}
            maxLength={60}
            aria-label={t.campo}
          />
          <button className="btn btn-secundario" disabled={pendente || !nome.trim()}>
            <Plus className="size-4" aria-hidden /> Adicionar
          </button>
        </form>
      )}
    </Secao>
  );
}
