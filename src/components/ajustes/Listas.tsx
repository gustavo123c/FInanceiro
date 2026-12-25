"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, Check, Merge, Pencil, Plus } from "lucide-react";
import { arquivarCategoria, arquivarConta, juntarCategorias, juntarPessoas, renomearPessoa, salvarCategoria, salvarConta } from "@/app/acoes-ajustes";
import type { Categoria } from "@/lib/tipos-app";
import { useApp } from "@/components/app/contexto";
import { Folha } from "@/components/ui/Folha";
import { CORES_CATEGORIA, ICONES_DISPONIVEIS, IconeCategoria } from "@/components/Icone";
import { OPCOES_DIA, Secao, useAcao } from "./comum";

// ---------------------------------------------------------------- categorias
type Edicao = { id?: string; nome: string; cor: string; icone: string } | null;

export function SecaoCategorias({ categorias }: { categorias: Categoria[] }) {
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [juntar, setJuntar] = useState<Categoria | null>(null);
  const [destino, setDestino] = useState("");
  const [verArquivadas, setVerArquivadas] = useState(false);
  const { pendente, rodar } = useAcao();
  const ativas = categorias.filter((c) => !c.arquivada);
  const arquivadas = categorias.filter((c) => c.arquivada);
  const lista = verArquivadas ? arquivadas : ativas;

  return (
    <Secao
      id="categorias"
      titulo="Categorias"
      descricao="Organize seus gastos. Juntar move todos os lançamentos para a outra categoria."
      acao={
        <button type="button" className="btn btn-secundario btn-sm" onClick={() => setEdicao({ nome: "", cor: CORES_CATEGORIA[0], icone: "circle-ellipsis" })}>
          <Plus className="size-4" aria-hidden /> Nova categoria
        </button>
      }
    >
      {arquivadas.length > 0 && (
        <div className="mb-3 flex gap-2">
          <button type="button" className="chip" aria-pressed={!verArquivadas} onClick={() => setVerArquivadas(false)}>
            Ativas ({ativas.length})
          </button>
          <button type="button" className="chip" aria-pressed={verArquivadas} onClick={() => setVerArquivadas(true)}>
            Arquivadas ({arquivadas.length})
          </button>
        </div>
      )}
      <ul className="-mx-2 grid gap-x-4 sm:grid-cols-2">
        {lista.map((c) => (
          <li key={c.id} className="group hover:bg-superficie-2 flex items-center gap-3 rounded-lg px-2 py-1.5">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-full"
              style={{ background: `color-mix(in srgb, ${c.cor} 18%, transparent)`, color: c.cor }}
            >
              <IconeCategoria nome={c.icone} tipo="saida" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium">{c.nome}</span>
              <span className="text-texto-3 block text-[12px]">
                {c.usos ? `${c.usos} ${c.usos === 1 ? "uso recente" : "usos recentes"}` : "Sem uso recente"}
              </span>
            </span>
            <div className="flex opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
              {!c.arquivada && (
                <>
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-8"
                    aria-label={`Editar ${c.nome}`}
                    data-dica="Editar"
                    onClick={() => setEdicao({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone })}
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-8"
                    aria-label={`Juntar ${c.nome} com outra`}
                    data-dica="Juntar"
                    onClick={() => {
                      setJuntar(c);
                      setDestino("");
                    }}
                  >
                    <Merge className="size-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-fantasma btn-icone size-8"
                aria-label={c.arquivada ? `Restaurar ${c.nome}` : `Arquivar ${c.nome}`}
                data-dica={c.arquivada ? "Restaurar" : "Arquivar"}
                disabled={pendente}
                onClick={() =>
                  rodar(
                    () => arquivarCategoria(c.id, !c.arquivada),
                    c.arquivada ? `${c.nome} restaurada` : `${c.nome} arquivada. Os lançamentos antigos continuam com ela.`,
                  )
                }
              >
                {c.arquivada ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              </button>
            </div>
          </li>
        ))}
      </ul>

      <Folha
        aberta={!!edicao}
        onFechar={() => setEdicao(null)}
        titulo={edicao?.id ? "Editar categoria" : "Nova categoria"}
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setEdicao(null)}>
              Cancelar
            </button>
            <button type="submit" form="form-categoria" className="btn btn-primario" disabled={pendente || !edicao?.nome.trim()}>
              Salvar
            </button>
          </div>
        }
      >
        {edicao && (
          <form
            id="form-categoria"
            className="space-y-5 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => salvarCategoria(edicao),
                edicao.id ? "Categoria atualizada" : "Categoria criada",
                () => setEdicao(null),
              );
            }}
          >
            <label className="block">
              <span className="rotulo">Nome</span>
              <input
                autoFocus
                data-foco
                className="campo mt-1"
                value={edicao.nome}
                maxLength={60}
                onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
              />
            </label>
            <fieldset>
              <legend className="rotulo mb-2">Cor</legend>
              <div className="flex flex-wrap gap-2">
                {CORES_CATEGORIA.map((cor) => (
                  <button
                    key={cor}
                    type="button"
                    aria-label={`Cor ${cor}`}
                    aria-pressed={edicao.cor === cor}
                    onClick={() => setEdicao({ ...edicao, cor })}
                    className="aria-pressed:ring-texto grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-[var(--superficie)] aria-pressed:ring-2"
                    style={{ background: cor }}
                  >
                    {edicao.cor === cor && <Check className="size-4 text-white" strokeWidth={3} />}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="rotulo mb-2">Ícone</legend>
              <div className="grid grid-cols-7 gap-1.5">
                {ICONES_DISPONIVEIS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    aria-label={ic}
                    aria-pressed={edicao.icone === ic}
                    onClick={() => setEdicao({ ...edicao, icone: ic })}
                    className={`grid aspect-square place-items-center rounded-lg ${edicao.icone === ic ? "bg-marca-suave text-marca ring-marca ring-2" : "text-texto-2 hover:bg-superficie-2"}`}
                  >
                    <IconeCategoria nome={ic} tipo="saida" className="size-[18px]" />
                  </button>
                ))}
              </div>
            </fieldset>
          </form>
        )}
      </Folha>

      <Folha
        aberta={!!juntar}
        onFechar={() => setJuntar(null)}
        titulo={`Juntar “${juntar?.nome ?? ""}”`}
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setJuntar(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primario"
              disabled={!destino || pendente}
              onClick={() =>
                juntar &&
                rodar(
                  () => juntarCategorias(juntar.id, destino),
                  "Categorias juntadas",
                  () => setJuntar(null),
                )
              }
            >
              Juntar
            </button>
          </div>
        }
      >
        <div className="space-y-3 px-5 pb-5 md:px-6">
          <p className="text-texto-2 text-[14px]">
            Todos os lançamentos, regras e metas de <b className="text-texto">{juntar?.nome}</b> passam para a categoria escolhida, e {juntar?.nome} deixa de
            existir.
          </p>
          <label className="block">
            <span className="rotulo">Mover para</span>
            <select className="campo mt-1" value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Escolha a categoria</option>
              {ativas
                .filter((c) => c.id !== juntar?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </Folha>
    </Secao>
  );
}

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
