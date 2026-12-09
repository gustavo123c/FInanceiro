"use client";

import { useState } from "react";
import { Archive, Building2, Plus, Users } from "lucide-react";
import { arquivarCentroCusto, salvarCentroCusto, salvarEmpresa } from "@/app/acoes-equipe";
import { PAPEIS } from "@/lib/atividade";
import { useApp } from "@/components/app/contexto";
import { PilhaAvatares } from "@/components/ui/Equipe";
import { LogoEmpresa } from "@/components/ui/Marca";
import { Secao, useAcao } from "./comum";

const PLURAL = { admin: "admins", editor: "editores", visualizador: "visualizadores" } as const;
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

export function SecaoCentrosCusto() {
  const { dados, podeEditar } = useApp();
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const { pendente, rodar } = useAcao();

  return (
    <Secao id="centros" titulo="Centros de custo" descricao="Agrupe lançamentos por área, projeto ou filial para os relatórios.">
      {dados.centrosCusto.length === 0 ? (
        <div className="vazio py-6">
          <span className="vazio-icone">
            <Building2 className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nenhum centro de custo</p>
          <p className="text-texto-2 text-[13px]">Exemplos: Comercial, Operações, Obra Vila Nova, Filial Campinas.</p>
        </div>
      ) : (
        <ul className="divide-borda border-borda mb-4 divide-y rounded-lg border">
          {dados.centrosCusto.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2">
              {c.codigo && <span className="valor text-texto-3 w-16 text-[12px]">{c.codigo}</span>}
              <span className="flex-1 text-[13.5px]">{c.nome}</span>
              {podeEditar && (
                <button
                  type="button"
                  className="btn btn-fantasma btn-icone size-8"
                  aria-label={`Arquivar ${c.nome}`}
                  data-dica="Arquivar"
                  disabled={pendente}
                  onClick={() => rodar(() => arquivarCentroCusto(c.id), `${c.nome} arquivado`)}
                >
                  <Archive className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {podeEditar && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            rodar(
              () => salvarCentroCusto({ nome, codigo }),
              "Centro de custo criado",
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
            aria-label="Código"
          />
          <input
            className="campo min-w-40 flex-1"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do centro de custo"
            maxLength={60}
            aria-label="Nome"
          />
          <button className="btn btn-secundario" disabled={pendente || !nome.trim()}>
            <Plus className="size-4" aria-hidden /> Adicionar
          </button>
        </form>
      )}
    </Secao>
  );
}
