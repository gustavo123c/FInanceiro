"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, Pencil, Plus } from "lucide-react";
import { arquivarConta, salvarConta } from "@/app/acoes-ajustes";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { OPCOES_DIA, Secao, useAcao } from "./comum";

// ---------------------------------------------------------------- contas
const TIPOS_CONTA = [
  { v: "corrente", r: "Conta corrente" },
  { v: "cartao", r: "Cartão de crédito" },
  { v: "carteira", r: "Dinheiro / carteira" },
  { v: "investimento", r: "Investimentos" },
];
export interface ContaAjustes {
  id: string;
  nome: string;
  tipo: string;
  diaVencimento: number | null;
  titularId: string | null;
  final: string;
  lancamentos: number;
}

export function SecaoContas({ contas }: { contas: ContaAjustes[] }) {
  const [ed, setEd] = useState<{ id?: string; nome: string; tipo: string; diaVencimento: number | null; titularId: string | null; final: string } | null>(null);
  const { pendente, rodar } = useAcao();
  const { dados } = useApp();
  return (
    <Secao
      id="contas"
      titulo="Contas e cartões"
      descricao="Onde o dinheiro está. Transferências entre elas não contam como gasto."
      acao={
        <button
          type="button"
          className="btn btn-secundario btn-sm"
          onClick={() => setEd({ nome: "", tipo: "corrente", diaVencimento: null, titularId: null, final: "" })}
        >
          <Plus className="size-4" aria-hidden /> Nova conta
        </button>
      }
    >
      <ul className="-mx-2">
        {contas.map((c) => (
          <li key={c.id} className="group hover:bg-superficie-2 flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="min-w-0 flex-1">
              <Link href={`/contas/${c.id}`} className="block truncate text-[14px] font-medium hover:underline">
                {c.nome}
              </Link>
              <span className="text-texto-3 block text-[12px]">
                {TIPOS_CONTA.find((t) => t.v === c.tipo)?.r}
                {c.final ? ` · final ${c.final}` : ""}
                {c.titularId ? ` · ${dados.titulares.find((t) => t.id === c.titularId)?.nome ?? "titular arquivado"}` : ""}
                {c.diaVencimento ? ` · vence dia ${c.diaVencimento}` : ""} · {c.lancamentos} {c.lancamentos === 1 ? "lançamento" : "lançamentos"}
              </span>
            </span>
            <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label={`Editar ${c.nome}`} data-dica="Editar" onClick={() => setEd(c)}>
              <Pencil className="size-4" />
            </button>
            {contas.length > 1 && (
              <button
                type="button"
                className="btn btn-fantasma btn-icone size-8"
                aria-label={`Arquivar ${c.nome}`}
                data-dica="Arquivar"
                disabled={pendente}
                onClick={() => rodar(() => arquivarConta(c.id), `${c.nome} arquivada`)}
              >
                <Archive className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <Folha
        aberta={!!ed}
        onFechar={() => setEd(null)}
        titulo={ed?.id ? "Editar conta" : "Nova conta"}
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setEd(null)}>
              Cancelar
            </button>
            <button type="submit" form="form-conta" className="btn btn-primario" disabled={pendente || !ed?.nome.trim()}>
              Salvar
            </button>
          </div>
        }
      >
        {ed && (
          <form
            id="form-conta"
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => salvarConta(ed),
                "Conta salva",
                () => setEd(null),
              );
            }}
          >
            <label className="block">
              <span className="rotulo">Nome</span>
              <input
                autoFocus
                data-foco
                className="campo mt-1"
                value={ed.nome}
                maxLength={60}
                placeholder="Ex.: Nubank"
                onChange={(e) => setEd({ ...ed, nome: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="rotulo">Tipo</span>
              <select className="campo mt-1" value={ed.tipo} onChange={(e) => setEd({ ...ed, tipo: e.target.value })}>
                {TIPOS_CONTA.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.r}
                  </option>
                ))}
              </select>
            </label>
            {dados.titulares.length > 0 && (
              <label className="block">
                <span className="rotulo">
                  Titular <span className="text-texto-3 font-normal">(opcional)</span>
                </span>
                <select className="campo mt-1" value={ed.titularId ?? ""} onChange={(e) => setEd({ ...ed, titularId: e.target.value || null })}>
                  <option value="">Nenhum</option>
                  {dados.titulares
                    .filter((t) => !t.arquivado || t.id === ed.titularId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="block">
              <span className="rotulo">
                Final da conta <span className="text-texto-3 font-normal">(opcional, até 6 números)</span>
              </span>
              <input
                className="campo mt-1"
                value={ed.final}
                maxLength={6}
                autoComplete="off"
                inputMode="numeric"
                placeholder="Ex.: 4321"
                onChange={(e) => setEd({ ...ed, final: e.target.value })}
              />
            </label>
            {ed.tipo === "cartao" && (
              <label className="block">
                <span className="rotulo">Vence no dia</span>
                <select
                  className="campo mt-1"
                  value={ed.diaVencimento ?? ""}
                  onChange={(e) => setEd({ ...ed, diaVencimento: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">Não informar</option>
                  {OPCOES_DIA.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </form>
        )}
      </Folha>
    </Secao>
  );
}
