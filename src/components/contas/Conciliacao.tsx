"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Ban, Check, ChevronLeft, Link2, Pencil, Undo2, X } from "lucide-react";
import {
  cancelarExtrato,
  conciliarPares,
  ignorarItem,
  lancarDoExtrato,
  reabrirItens,
  rejeitarSugestao,
  salvarSaldoInicial,
  voltarSugestao,
} from "@/app/acoes-contas";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import type { DadosConciliacao } from "@/lib/dados";
import { STATUS } from "@/lib/atividade";
import { sugerirCategoria } from "@/lib/financas/categorias";
import { efeitoNaConta, sugerirPares, tipoProvavel } from "@/lib/financas/conciliacao";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { TipoMovimento } from "@/lib/financas/tipos";
import type { ItemExtrato, TransacaoVista } from "@/lib/tipos-app";
import { EnviarExtrato } from "./EnviarExtrato";
import { HistoricoSincronizacoes } from "./Historico";
import { SaldoInicial } from "./SaldoInicial";

const PAGINA = 50;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

interface Edicao {
  marcado: boolean;
  tipo: TipoMovimento;
  descricao: string;
  categoriaId: string | null;
  outraContaId: string | null;
}

function Quadro({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: string; detalhe: string; tom?: "ok" | "alerta" }) {
  return (
    <div className="card p-4">
      <p className="text-texto-2 text-[12.5px]">{rotulo}</p>
      <p className={`valor mt-1 text-[22px] leading-tight font-semibold ${tom === "ok" ? "text-entrada" : tom === "alerta" ? "text-alerta" : ""}`}>{valor}</p>
      <p className="text-texto-3 mt-1 text-[12px]">{detalhe}</p>
    </div>
  );
}

function Bloco({ titulo, descricao, acao, children }: { titulo: string; descricao: string; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={titulo} className="card overflow-hidden p-0">
      <div className="border-borda flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:px-5">
        <div className="min-w-0">
          <h2 className="titulo-secao">{titulo}</h2>
          <p className="text-texto-2 text-[13px]">{descricao}</p>
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

function VerMais({ total, limite, onMais }: { total: number; limite: number; onMais: () => void }) {
  if (total <= limite) return null;
  return (
    <button type="button" className="text-marca border-borda min-h-11 w-full border-t text-[13px] font-medium" onClick={onMais}>
      Mostrar mais ({total - limite})
    </button>
  );
}

/** Confere uma conta com o extrato: o que bate, o que falta lançar e o que só existe aqui. */
export function Conciliacao({
  conta,
  extratos,
  pendentes,
  conferidos,
  candidatos,
  negados: recusados,
  historico,
  saldoSugerido,
  hoje,
}: DadosConciliacao & { hoje: string }) {
  const { dados, podeEditar, toast, abrirEdicao, cancelar } = useApp();
  const [ocupado, iniciar] = useTransition();
  const negados = useMemo(() => new Set(recusados), [recusados]);
  const [edicoes, setEdicoes] = useState<Record<string, Partial<Edicao>>>({});
  const [limites, setLimites] = useState({ pares: PAGINA, faltam: PAGINA, sobram: PAGINA, feitos: PAGINA });
  const [saldoAberto, setSaldoAberto] = useState(false);
  const [removendo, setRemovendo] = useState<string | null>(null);

  const porId = useMemo(() => new Map(candidatos.map((t) => [t.id, t])), [candidatos]);
  const pares = useMemo(
    () =>
      sugerirPares(
        pendentes,
        candidatos.map((t) => ({ ...t, efeito: efeitoNaConta(t, conta.id) })),
        negados,
      ),
    [pendentes, candidatos, conta.id, negados],
  );
  // Na tela, a mesma ordem do extrato (mais recentes primeiro).
  const ordem = new Map(pendentes.map((i, k) => [i.id, k]));
  const paresNaTela = [...pares].sort((a, b) => ordem.get(a.item)! - ordem.get(b.item)!);
  const itemPorId = new Map(pendentes.map((i) => [i.id, i]));
  const comPar = new Set(pares.map((p) => p.item));
  const usados = new Set(pares.map((p) => p.transacao));
  const certos = pares.filter((p) => p.certeza);
  const faltam = pendentes.filter((i) => !comPar.has(i.id));
  const recusadas = recusados.flatMap((par) => {
    const [item, transacao] = par.split("|");
    const i = itemPorId.get(item);
    const t = porId.get(transacao);
    return i && t ? [{ i, t }] : [];
  });
  const ultimo = extratos[0];
  const inicioConta = conta.saldoInicial.data ?? "";
  const sobram = candidatos.filter(
    (t) =>
      ultimo &&
      t.status === "pago" &&
      t.data &&
      t.data >= ultimo.inicio &&
      t.data <= ultimo.fim &&
      t.data >= inicioConta &&
      !usados.has(t.id) &&
      efeitoNaConta(t, conta.id),
  );

  const catPorNome = new Map(dados.categorias.map((c) => [c.nome, c.id]));
  const outras = dados.contas.filter((c) => c.id !== conta.id);
  const sugerida = (descricao: string) => catPorNome.get(sugerirCategoria(descricao, dados.regras) ?? "") ?? null;
  const edicao = (i: ItemExtrato): Edicao => ({
    marcado: true,
    tipo: tipoProvavel(i.valorCentavos, i.descricao),
    descricao: i.descricao,
    categoriaId: sugerida(i.descricao),
    outraContaId: null,
    ...edicoes[i.id],
  });
  const mudar = (id: string, p: Partial<Edicao>) => setEdicoes((e) => ({ ...e, [id]: { ...e[id], ...p } }));
  const prontos = faltam.map((i) => ({ i, e: edicao(i) })).filter(({ e }) => e.marcado && e.descricao.trim());

  function rodar<T extends object>(f: () => Promise<({ ok: true } & T) | { ok: false; erro: string }>, depois?: (r: T) => void) {
    iniciar(async () => {
      const r = await f();
      if (!r.ok) toast({ mensagem: r.erro, tipo: "erro" });
      else depois?.(r);
    });
  }

  const confirmar = (lista: typeof pares) =>
    rodar(
      () => conciliarPares(lista.map(({ item, transacao }) => ({ item, transacao }))),
      () => {
        toast({
          mensagem: plural(lista.length, "lançamento conferido", "lançamentos conferidos"),
          // Conta em aberto que virou paga volta a ficar em aberto.
          acao: { rotulo: "Desfazer", executar: () => rodar(() => reabrirItens(lista.map((p) => p.item))) },
        });
      },
    );

  const lancar = (lista: typeof prontos) =>
    rodar(
      () =>
        lancarDoExtrato(
          lista.map(({ i, e }) => ({
            itemId: i.id,
            tipo: e.tipo,
            descricao: e.descricao.trim(),
            categoriaId: e.tipo === "saida" ? e.categoriaId : null,
            sugeridaId: sugerida(i.descricao),
            outraContaId: e.tipo === "transferencia" ? e.outraContaId : null,
          })),
        ),
      ({ ids }) =>
        toast({
          mensagem: plural(ids.length, "lançamento criado", "lançamentos criados"),
          acao: { rotulo: "Desfazer", executar: () => cancelar(ids) },
        }),
    );

  const diferenca = conta.banco ? conta.banco.saldoNoDia - conta.banco.saldo : null;

  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <Link href="/contas" className="text-texto-2 hover:text-texto inline-flex min-h-9 items-center gap-1 text-[13px]">
        <ChevronLeft className="size-4" aria-hidden /> Contas
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="titulo-pagina truncate">{conta.nome}</h1>
          <p className="text-texto-2 text-[13px]">
            {conta.saldoInicial.data ? (
              <>
                Saldo inicial de <span className="valor">{formatarBRL(conta.saldoInicial.centavos)}</span> em {formatarData(conta.saldoInicial.data)}
              </>
            ) : (
              "Saldo inicial não informado"
            )}
          </p>
        </div>
        {podeEditar && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secundario btn-sm" onClick={() => setSaldoAberto(true)}>
              <Pencil className="size-4" aria-hidden /> Saldo inicial
            </button>
            <EnviarExtrato contaId={conta.id} nomeConta={conta.nome} contaBancoAnterior={extratos.find((e) => e.contaBanco)?.contaBanco ?? null} hoje={hoje} />
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Quadro rotulo="Saldo no site" valor={formatarBRL(conta.saldo)} detalhe={`Hoje, ${plural(conta.movimentos, "lançamento pago", "lançamentos pagos")}`} />
        <Quadro
          rotulo="Saldo no banco"
          valor={conta.banco ? formatarBRL(conta.banco.saldo) : "—"}
          detalhe={
            conta.banco
              ? `Em ${formatarData(conta.banco.data)}, pelo extrato`
              : extratos.length
                ? "O extrato não trouxe o saldo"
                : "Envie o extrato para comparar"
          }
        />
        <Quadro
          rotulo="Diferença"
          valor={diferenca === null ? "—" : formatarBRL(diferenca, { sinal: diferenca !== 0 })}
          detalhe={
            diferenca === null
              ? "Site menos banco"
              : diferenca === 0
                ? "Tudo certo: os dois batem"
                : `No site havia ${formatarBRL(conta.banco!.saldoNoDia)} em ${formatarData(conta.banco!.data)}`
          }
          tom={diferenca === null ? undefined : diferenca === 0 ? "ok" : "alerta"}
        />
      </div>

      {!conta.saldoInicial.data && podeEditar && (
        <div role="note" className="card flex flex-wrap items-center gap-3 p-4 text-[13.5px]">
          <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 basis-60">
            {saldoSugerido ? (
              <>
                Pelo extrato, a conta começou {formatarData(saldoSugerido.data)} com <b className="valor">{formatarBRL(saldoSugerido.centavos)}</b>. Use esse
                valor para o site partir do mesmo ponto que o banco.
              </>
            ) : (
              "Diga quanto a conta tinha num dia, e o site soma a partir dali. Sem isso, o saldo considera só o que você lançou."
            )}
          </p>
          {saldoSugerido ? (
            <button
              type="button"
              className="btn btn-primario btn-sm"
              disabled={ocupado}
              onClick={() =>
                rodar(
                  () => salvarSaldoInicial(conta.id, saldoSugerido.centavos, saldoSugerido.data),
                  () => toast({ mensagem: "Saldo inicial salvo" }),
                )
              }
            >
              Usar esse valor
            </button>
          ) : (
            <button type="button" className="btn btn-secundario btn-sm" onClick={() => setSaldoAberto(true)}>
              Informar saldo
            </button>
          )}
        </div>
      )}

      {pares.length > 0 && (
        <Bloco
          titulo="Já está lançado?"
          descricao="Mesmo valor e data próxima. Confirme para marcar como conferido."
          acao={
            podeEditar &&
            certos.length > 0 && (
              <button type="button" className="btn btn-primario btn-sm" disabled={ocupado} onClick={() => confirmar(certos)}>
                <Check className="size-4" aria-hidden /> Confirmar{" "}
                {certos.length === pares.length ? (certos.length === 1 ? "" : `os ${certos.length}`) : `os ${certos.length} mais certos`}
              </button>
            )
          }
        >
          <ul className="divide-borda divide-y">
            {paresNaTela.slice(0, limites.pares).map((p) => {
              const i = itemPorId.get(p.item)!;
              const t = porId.get(p.transacao)!;
              return (
                <li key={p.item} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-5">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex items-baseline justify-between gap-3 text-[14px]">
                      <span className="min-w-0 truncate" title={i.descricao}>
                        {i.descricao}
                      </span>
                      <ValorLiquido centavos={i.valorCentavos} className="shrink-0 font-medium" />
                    </p>
                    <p className="text-texto-2 mt-0.5 flex items-center gap-1.5 text-[12.5px]">
                      <span className="shrink-0">{formatarData(i.data)}</span>
                      <Link2 className="text-texto-3 size-3.5 shrink-0" aria-hidden />
                      <button
                        type="button"
                        className="min-w-0 truncate text-left underline decoration-dotted underline-offset-2"
                        onClick={() => abrirEdicao(t)}
                      >
                        {t.descricao}
                        {t.data ? ` · ${formatarData(t.data)}` : " · sem data"}
                      </button>
                    </p>
                    {(!p.certeza || t.status !== "pago") && (
                      <p className="text-alerta mt-0.5 text-[12px]">
                        {t.status !== "pago"
                          ? `Está como ${STATUS[t.status].rotulo.toLowerCase()}: ao confirmar, vira paga em ${formatarData(i.data)}.`
                          : p.dias === null
                            ? `Está sem data: ao confirmar, recebe ${formatarData(i.data)}.`
                            : p.dias > 3
                              ? `${plural(p.dias, "dia", "dias")} de diferença. Confira antes.`
                              : "Há outro lançamento com esse valor. Confira antes."}
                      </p>
                    )}
                  </div>
                  {podeEditar && (
                    <div className="flex gap-2 max-sm:w-full">
                      <button type="button" className="btn btn-secundario btn-sm max-sm:flex-1" disabled={ocupado} onClick={() => confirmar([p])}>
                        <Check className="size-4" aria-hidden /> É este
                      </button>
                      <button
                        type="button"
                        className="btn btn-fantasma btn-sm max-sm:flex-1"
                        disabled={ocupado}
                        onClick={() =>
                          rodar(
                            () => rejeitarSugestao(p.item, p.transacao),
                            () =>
                              toast({
                                mensagem: "Sugestão recusada",
                                acao: { rotulo: "Desfazer", executar: () => rodar(() => voltarSugestao(p.item, p.transacao)) },
                              }),
                          )
                        }
                      >
                        <X className="size-4" aria-hidden /> Não é
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <VerMais total={pares.length} limite={limites.pares} onMais={() => setLimites((l) => ({ ...l, pares: l.pares + PAGINA }))} />
        </Bloco>
      )}

      {faltam.length > 0 && (
        <Bloco
          titulo="Falta lançar"
          descricao="Está no banco e não está no site. Confira o tipo e a categoria antes de lançar."
          acao={
            podeEditar && (
              <button type="button" className="btn btn-primario btn-sm" disabled={ocupado || !prontos.length} onClick={() => lancar(prontos)}>
                {ocupado ? "Salvando…" : `Lançar ${prontos.length}`}
              </button>
            )
          }
        >
          {podeEditar && (
            <label className="border-borda flex min-h-11 items-center gap-3 border-b px-4 text-[13px] md:px-5">
              <input
                type="checkbox"
                className="size-5 accent-[var(--marca)]"
                checked={faltam.every((i) => edicao(i).marcado)}
                onChange={(ev) => {
                  const marcado = ev.target.checked;
                  setEdicoes((e) => ({ ...e, ...Object.fromEntries(faltam.map((i) => [i.id, { ...e[i.id], marcado }])) }));
                }}
              />
              Marcar todos ({faltam.length})
            </label>
          )}
          <ul className="divide-borda divide-y">
            {faltam.slice(0, limites.faltam).map((i) => {
              const e = edicao(i);
              if (!podeEditar)
                return (
                  <li key={i.id} className="flex items-baseline gap-3 px-4 py-3 text-[14px] md:px-5">
                    <span className="text-texto-2 shrink-0 text-[12.5px]">{formatarData(i.data)}</span>
                    <span className="min-w-0 flex-1 truncate">{i.descricao}</span>
                    <ValorLiquido centavos={i.valorCentavos} className="font-medium" />
                  </li>
                );
              return (
                <li key={i.id} className={`flex gap-3 px-4 py-3 md:px-5 ${e.marcado ? "" : "opacity-60"}`}>
                  <input
                    type="checkbox"
                    aria-label={`Lançar ${i.descricao}`}
                    className="mt-2.5 size-5 shrink-0 accent-[var(--marca)]"
                    checked={e.marcado}
                    onChange={(ev) => mudar(i.id, { marcado: ev.target.checked })}
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="text-texto-2 text-[12.5px]">{formatarData(i.data)}</span>
                      <ValorLiquido centavos={i.valorCentavos} className="text-[14px] font-medium" />
                    </p>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_11rem_auto]">
                      <input
                        aria-label="Descrição"
                        className="campo py-2 text-sm"
                        value={e.descricao}
                        maxLength={120}
                        onChange={(ev) => mudar(i.id, { descricao: ev.target.value })}
                      />
                      <select
                        aria-label="Tipo"
                        className="campo py-2 text-sm"
                        value={e.tipo}
                        onChange={(ev) => mudar(i.id, { tipo: ev.target.value as TipoMovimento })}
                      >
                        {i.valorCentavos > 0 ? (
                          <option value="entrada">Entrada</option>
                        ) : (
                          <>
                            <option value="saida">Gasto</option>
                            <option value="investimento">Investimento</option>
                          </>
                        )}
                        <option value="transferencia">Transferência</option>
                      </select>
                      {e.tipo === "saida" ? (
                        <select
                          aria-label="Categoria"
                          className="campo py-2 text-sm"
                          value={e.categoriaId ?? ""}
                          onChange={(ev) => mudar(i.id, { categoriaId: ev.target.value || null })}
                        >
                          <option value="">Sem categoria</option>
                          {dados.categorias.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nome}
                            </option>
                          ))}
                        </select>
                      ) : e.tipo === "transferencia" ? (
                        <select
                          aria-label={i.valorCentavos > 0 ? "De qual conta" : "Para qual conta"}
                          className="campo py-2 text-sm"
                          value={e.outraContaId ?? ""}
                          onChange={(ev) => mudar(i.id, { outraContaId: ev.target.value || null })}
                        >
                          <option value="">{i.valorCentavos > 0 ? "De outro banco" : "Para outro banco"}</option>
                          {outras.map((c) => (
                            <option key={c.id} value={c.id}>
                              {i.valorCentavos > 0 ? "De" : "Para"} {c.nome}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="hidden sm:block" />
                      )}
                      <button
                        type="button"
                        className="btn btn-fantasma btn-sm"
                        disabled={ocupado}
                        onClick={() =>
                          rodar(
                            () => ignorarItem(i.id),
                            () => toast({ mensagem: "Item ignorado", acao: { rotulo: "Desfazer", executar: () => rodar(() => reabrirItens([i.id])) } }),
                          )
                        }
                      >
                        Ignorar
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <VerMais total={faltam.length} limite={limites.faltam} onMais={() => setLimites((l) => ({ ...l, faltam: l.faltam + PAGINA }))} />
        </Bloco>
      )}

      {ultimo && pendentes.length === 0 && (
        <div className="card flex items-center gap-3 p-4 text-[14px]">
          <Check className="text-entrada size-5 shrink-0" aria-hidden />
          <p>Todos os itens do extrato estão conferidos.</p>
        </div>
      )}

      {sobram.length > 0 && (
        <Bloco
          titulo="Só está no site"
          descricao={`Lançado nesta conta entre ${formatarData(ultimo.inicio)} e ${formatarData(ultimo.fim)}, mas o banco não mostra. Pode ser de outra conta, repetido ou com valor errado.`}
        >
          <ul className="divide-borda divide-y">
            {sobram.slice(0, limites.sobram).map((t: TransacaoVista) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="hover:bg-superficie-2 flex min-h-12 w-full items-baseline gap-3 px-4 py-3 text-left text-[14px] md:px-5"
                  onClick={() => abrirEdicao(t)}
                >
                  <span className="text-texto-2 shrink-0 text-[12.5px]">{formatarData(t.data)}</span>
                  <span className="min-w-0 flex-1 truncate">{t.descricao}</span>
                  <ValorLiquido centavos={efeitoNaConta(t, conta.id)} className="shrink-0 font-medium" />
                </button>
              </li>
            ))}
          </ul>
          <VerMais total={sobram.length} limite={limites.sobram} onMais={() => setLimites((l) => ({ ...l, sobram: l.sobram + PAGINA }))} />
        </Bloco>
      )}

      {recusadas.length > 0 && (
        <details className="card overflow-hidden p-0">
          <summary className="titulo-secao cursor-pointer px-4 py-3.5 md:px-5">Sugestões recusadas ({recusadas.length})</summary>
          <ul className="divide-borda border-borda divide-y border-t">
            {recusadas.map(({ i, t }) => (
              <li key={`${i.id}|${t.id}`} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px] md:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{i.descricao}</span>
                  <span className="text-texto-3 block truncate text-[12.5px]">não é “{t.descricao}”</span>
                </span>
                <ValorLiquido centavos={i.valorCentavos} className="shrink-0" />
                {podeEditar && (
                  <button type="button" className="btn btn-fantasma btn-sm" disabled={ocupado} onClick={() => rodar(() => voltarSugestao(i.id, t.id))}>
                    <Undo2 className="size-4" aria-hidden /> Desfazer
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {conferidos.length > 0 && (
        <details className="card overflow-hidden p-0">
          <summary className="titulo-secao cursor-pointer px-4 py-3.5 md:px-5">
            Conferidos e ignorados ({conferidos.length === 200 ? "200 mais recentes" : conferidos.length})
          </summary>
          <ul className="divide-borda border-borda divide-y border-t">
            {conferidos.slice(0, limites.feitos).map((i) => {
              const mudou = i.transacao && (i.transacao.status !== "pago" || efeitoNaConta(i.transacao, conta.id) !== i.valorCentavos);
              return (
                <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 md:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-3 text-[14px]">
                      <span className="min-w-0 truncate">{i.transacao?.descricao ?? i.descricao}</span>
                      <ValorLiquido centavos={i.valorCentavos} className="shrink-0" />
                    </p>
                    <p className={`text-[12.5px] ${mudou ? "text-alerta" : "text-texto-3"}`}>
                      {formatarData(i.data)}
                      {i.ignorado ? " · ignorado" : mudou ? " · o lançamento mudou depois de conferido" : ""}
                    </p>
                  </div>
                  {podeEditar && (
                    <button
                      type="button"
                      className="btn btn-fantasma btn-icone size-9 shrink-0"
                      disabled={ocupado}
                      aria-label={`${i.ignorado ? "Deixar de ignorar" : "Separar do extrato"}: ${i.descricao}`}
                      data-dica={i.ignorado ? "Deixar de ignorar" : "Separar do extrato"}
                      onClick={() => rodar(() => reabrirItens([i.id]))}
                    >
                      <Undo2 className="size-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <VerMais total={conferidos.length} limite={limites.feitos} onMais={() => setLimites((l) => ({ ...l, feitos: l.feitos + PAGINA }))} />
        </details>
      )}

      {extratos.length > 0 && (
        <details className="card overflow-hidden p-0">
          <summary className="titulo-secao cursor-pointer px-4 py-3.5 md:px-5">Extratos importados ({extratos.length})</summary>
          <ul className="divide-borda border-borda divide-y border-t">
            {extratos.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-5">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-[14px]">{e.nomeArquivo}</p>
                  <p className="text-texto-3 text-[12.5px]">
                    {formatarData(e.inicio)} a {formatarData(e.fim)}
                    {e.contaBanco ? ` · ${e.contaBanco}` : ""}
                  </p>
                </div>
                {podeEditar &&
                  (removendo === e.id ? (
                    <div role="alert" className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span>Cancelar este extrato? Os itens dele saem daqui e os lançamentos continuam.</span>
                      <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setRemovendo(null)}>
                        Voltar
                      </button>
                      <button
                        type="button"
                        className="btn btn-perigo btn-sm"
                        disabled={ocupado}
                        onClick={() =>
                          rodar(
                            () => cancelarExtrato(e.id),
                            () => {
                              setRemovendo(null);
                              toast({ mensagem: "Extrato cancelado" });
                            },
                          )
                        }
                      >
                        Cancelar extrato
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-fantasma btn-icone size-9"
                      aria-label={`Cancelar ${e.nomeArquivo}`}
                      data-dica="Cancelar extrato"
                      onClick={() => setRemovendo(e.id)}
                    >
                      <Ban className="size-4" />
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </details>
      )}

      {historico.length > 0 && (
        <details className="card overflow-hidden p-0">
          <summary className="titulo-secao cursor-pointer px-4 py-3.5 md:px-5">Histórico de importações</summary>
          <div className="border-borda border-t">
            <HistoricoSincronizacoes lista={historico} />
          </div>
        </details>
      )}

      <SaldoInicial
        key={`${conta.saldoInicial.data}-${conta.saldoInicial.centavos}`}
        conta={conta}
        hoje={hoje}
        aberta={saldoAberto}
        onFechar={() => setSaldoAberto(false)}
      />
    </div>
  );
}
