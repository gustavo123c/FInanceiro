"use client";

import { useState } from "react";
import { Building2, Plus, UserRound } from "lucide-react";
import { salvarTitular, type DadosTitular } from "@/app/acoes-cadastros";
import { documentoOculto, formatarDocumento } from "@/lib/financas/documento";
import { Folha } from "@/components/ui/Folha";
import { Secao, useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { Acoes, Campo, Rodape } from "./pecas";

export interface TitularCadastro {
  id: string;
  nome: string;
  tipo: "pf" | "pj";
  documento: string | null;
  arquivado: boolean;
  contas: string[];
}
export function SecaoTitulares({ titulares }: { titulares: TitularCadastro[] }) {
  const { podeEditar } = useApp();
  const [ed, setEd] = useState<DadosTitular | null>(null);
  const { pendente, rodar } = useAcao();
  const novo = () => setEd({ nome: "", tipo: "pj", documento: "" });
  return (
    <Secao
      aberta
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
