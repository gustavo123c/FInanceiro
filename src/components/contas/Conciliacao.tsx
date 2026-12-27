"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, Pencil } from "lucide-react";
import { conciliarPares, ignorarItens, lancarDoExtrato, reabrirItens, rejeitarSugestao, salvarSaldoInicial, voltarSugestao } from "@/app/acoes-contas";
import { BotaoDocumentos } from "@/components/app/Anexos";
import { useApp } from "@/components/app/contexto";
import { ValorLiquido } from "@/components/ui/Valor";
import type { DadosConciliacao } from "@/lib/dados";
import { sugerirCategoria, categoriaDaLista } from "@/lib/financas/categorias";
import { efeitoNaConta, efeitoNoPar, sugerirPares, tipoProvavel } from "@/lib/financas/conciliacao";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { nomeMes } from "@/lib/financas/periodo";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { ItemExtrato, TransacaoVista } from "@/lib/tipos-app";
import { EnviarExtrato } from "./EnviarExtrato";
import { HistoricoSincronizacoes } from "./Historico";
import { ItemParaLancar, type Edicao } from "./ItemParaLancar";
import { LinhaPar } from "./LinhaPar";
import { SaldoInicial } from "./SaldoInicial";
import { Bloco, DeAntes, PAGINA, plural, QuadrosDaConta, QuadrosDoCartao, VerMais } from "./PecasConciliacao";
import { Conferidos, ExtratosImportados, Recusadas } from "./JaResolvidos";
import { useRodar } from "./rodar";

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
  gastoNoMes,
  desde,
  hoje,
}: DadosConciliacao & { hoje: string }) {
  const { dados, podeEditar, toast, abrirEdicao, cancelar } = useApp();
  const [ocupado, rodar] = useRodar();
  const negados = useMemo(() => new Set(recusados), [recusados]);
  const [edicoes, setEdicoes] = useState<Record<string, Partial<Edicao>>>({});
  const [limites, setLimites] = useState({ pares: PAGINA, faltam: PAGINA, sobram: PAGINA });
  const [saldoAberto, setSaldoAberto] = useState(false);
  const [comAntigos, setComAntigos] = useState(false);

  const porId = useMemo(() => new Map(candidatos.map((t) => [t.id, t])), [candidatos]);
  const pares = useMemo(
    () =>
      sugerirPares(
        pendentes,
        candidatos.map((t) => ({ ...t, efeito: efeitoNoPar(t, conta.id) })),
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
  const semPar = pendentes.filter((i) => !comPar.has(i.id));
  // Fora da lista, para "Lançar todos" não trazer sem querer semanas que a pessoa nunca anotou.
  const antigos = comAntigos || !desde ? [] : semPar.filter((i) => i.data < desde);
  const faltam = antigos.length ? semPar.filter((i) => i.data >= desde!) : semPar;
  const recusadas = recusados.flatMap((par) => {
    const [item, transacao] = par.split("|");
    const i = itemPorId.get(item);
    const t = porId.get(transacao);
    return i && t ? [{ i, t }] : [];
  });
  const ultimo = extratos[0];
  const cartao = conta.tipo === "cartao";
  const compras = pendentes.filter((i) => i.valorCentavos < 0);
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
  const sugerida = (descricao: string) => catPorNome.get(categoriaDaLista(sugerirCategoria(descricao, dados.regras), [...catPorNome.keys()]) ?? "") ?? null;
  const edicao = (i: ItemExtrato): Edicao => ({
    marcado: true,
    tipo: tipoProvavel(i.valorCentavos, i.descricao, cartao),
    descricao: descricaoLimpa(i.descricao),
    categoriaId: sugerida(i.descricao),
    outraContaId: null,
    ...edicoes[i.id],
  });
  const mudar = (id: string, p: Partial<Edicao>) => setEdicoes((e) => ({ ...e, [id]: { ...e[id], ...p } }));
  const prontos = faltam.map((i) => ({ i, e: edicao(i) })).filter(({ e }) => e.marcado && e.descricao.trim());
  const somaDosMarcados = prontos.reduce((s, { i, e }) => (e.tipo === "transferencia" ? s : s + i.valorCentavos), 0);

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

  const ignorar = (lista: string[]) =>
    rodar(
      () => ignorarItens(lista),
      () =>
        toast({
          mensagem: plural(lista.length, "item ignorado", "itens ignorados"),
          acao: { rotulo: "Desfazer", executar: () => rodar(() => reabrirItens(lista)) },
        }),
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

  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      <Link href="/contas" className="text-texto-2 hover:text-texto inline-flex min-h-9 items-center gap-1 text-[13px] max-md:min-h-11">
        <ChevronLeft className="size-4" aria-hidden /> Contas
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="titulo-pagina truncate">{conta.nome}</h1>
          <p className="text-texto-2 text-[13px]">
            {cartao ? (
              "Cartão de crédito"
            ) : conta.saldoInicial.data ? (
              <>
                Saldo inicial de <span className="valor">{formatarBRL(conta.saldoInicial.centavos)}</span> em {formatarData(conta.saldoInicial.data)}
              </>
            ) : (
              "Saldo inicial não informado"
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BotaoDocumentos vinculo={{ tipo: "conta", id: conta.id }} nome={conta.nome} comTexto />
          {podeEditar && (
            <>
              {(!cartao || conta.saldoInicial.data) && (
                <button type="button" className="btn btn-secundario btn-sm" onClick={() => setSaldoAberto(true)}>
                  <Pencil className="size-4" aria-hidden /> Saldo inicial
                </button>
              )}
              <EnviarExtrato
                contaId={conta.id}
                nomeConta={conta.nome}
                contaBancoAnterior={extratos.find((e) => e.contaBanco)?.contaBanco ?? null}
                hoje={hoje}
              />
            </>
          )}
        </div>
      </div>

      {cartao ? (
        <QuadrosDoCartao
          mes={nomeMes(hoje.slice(0, 7)).toLowerCase()}
          gastoNoMes={gastoNoMes}
          aConferir={{ quantos: compras.length, centavos: compras.reduce((s, i) => s - i.valorCentavos, 0) }}
        />
      ) : (
        <QuadrosDaConta conta={conta} temExtrato={extratos.length > 0} />
      )}

      {!cartao && !conta.saldoInicial.data && podeEditar && (
        <div role="note" className="border-borda-forte flex flex-wrap items-center gap-3 border-y py-4 text-[13.5px]">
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

      {antigos.length > 0 && podeEditar && (
        <DeAntes
          quantos={antigos.length}
          desde={desde!}
          ocupado={ocupado}
          onIgnorar={() => ignorar(antigos.map((i) => i.id))}
          onMostrar={() => setComAntigos(true)}
        />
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
                <LinhaPar
                  key={p.item}
                  par={p}
                  item={i}
                  lancamento={t}
                  ocupado={ocupado}
                  onConfirmar={() => confirmar([p])}
                  onRecusar={() =>
                    rodar(
                      () => rejeitarSugestao(p.item, p.transacao),
                      () =>
                        toast({
                          mensagem: "Sugestão recusada",
                          acao: { rotulo: "Desfazer", executar: () => rodar(() => voltarSugestao(p.item, p.transacao)) },
                        }),
                    )
                  }
                />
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
              <div className="flex gap-2">
                {prontos.length > 1 && (
                  <button type="button" className="btn btn-fantasma btn-sm" disabled={ocupado} onClick={() => ignorar(prontos.map(({ i }) => i.id))}>
                    Ignorar {prontos.length}
                  </button>
                )}
                <button type="button" className="btn btn-primario btn-sm" disabled={ocupado || !prontos.length} onClick={() => lancar(prontos)}>
                  {ocupado ? "Salvando…" : `Lançar ${prontos.length}`}
                </button>
              </div>
            )
          }
        >
          {podeEditar && (
            <label className="border-borda flex min-h-11 items-center gap-3 border-b text-[13px]">
              <input
                type="checkbox"
                className="size-5 accent-[var(--marca)]"
                checked={faltam.every((i) => edicao(i).marcado)}
                onChange={(ev) => {
                  const marcado = ev.target.checked;
                  setEdicoes((e) => ({ ...e, ...Object.fromEntries(faltam.map((i) => [i.id, { ...e[i.id], marcado }])) }));
                }}
              />
              <span className="min-w-0 flex-1">Marcar todos ({faltam.length})</span>
              {/* Lançar muda os totais do mês: melhor ver quanto antes de tocar no botão. */}
              {somaDosMarcados !== 0 && (
                <span className="text-texto-2 shrink-0">
                  Marcados: <ValorLiquido centavos={somaDosMarcados} className="font-medium" />
                </span>
              )}
            </label>
          )}
          <ul className="divide-borda divide-y">
            {faltam.slice(0, limites.faltam).map((i) => {
              const e = edicao(i);
              if (!podeEditar)
                return (
                  <li key={i.id} className="flex items-baseline gap-3 py-3 text-[14px]">
                    <span className="text-texto-2 shrink-0 text-[12.5px]">{dataCurta(i.data)}</span>
                    <span className="min-w-0 flex-1 truncate">{descricaoLimpa(i.descricao)}</span>
                    <ValorLiquido centavos={i.valorCentavos} className="font-medium" />
                  </li>
                );
              return (
                <ItemParaLancar
                  key={i.id}
                  item={i}
                  edicao={e}
                  categorias={dados.categorias}
                  outrasContas={outras}
                  ocupado={ocupado}
                  onMudar={(p) => mudar(i.id, p)}
                  onIgnorar={() => ignorar([i.id])}
                />
              );
            })}
          </ul>
          <VerMais total={faltam.length} limite={limites.faltam} onMais={() => setLimites((l) => ({ ...l, faltam: l.faltam + PAGINA }))} />
        </Bloco>
      )}

      {ultimo && pendentes.length === 0 && (
        <div className="dobra flex items-center gap-3 pt-4 text-[14px]">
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
                <button type="button" className="linha-toque flex min-h-12 items-baseline gap-3 py-3 text-left text-[14px]" onClick={() => abrirEdicao(t)}>
                  <span className="text-texto-2 shrink-0 text-[12.5px]">{dataCurta(t.data)}</span>
                  <span className="min-w-0 flex-1 truncate">{t.descricao}</span>
                  <ValorLiquido centavos={efeitoNaConta(t, conta.id)} className="shrink-0 font-medium" />
                </button>
              </li>
            ))}
          </ul>
          <VerMais total={sobram.length} limite={limites.sobram} onMais={() => setLimites((l) => ({ ...l, sobram: l.sobram + PAGINA }))} />
        </Bloco>
      )}

      <Recusadas lista={recusadas} ocupado={ocupado} rodar={rodar} />
      <Conferidos itens={conferidos} contaId={conta.id} ocupado={ocupado} rodar={rodar} />
      <ExtratosImportados extratos={extratos} ocupado={ocupado} rodar={rodar} />

      {historico.length > 0 && (
        <details className="dobra">
          <summary className="titulo-secao min-h-12 cursor-pointer py-3.5">Histórico de importações</summary>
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
