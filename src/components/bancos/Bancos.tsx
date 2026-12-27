"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { FlaskConical, Landmark, Link2, Link2Off, List, RefreshCw, Unplug } from "lucide-react";
import {
  conectarInstituicao,
  consultarTransacoes,
  desconectarInstituicao,
  desligarContaDoBanco,
  lancarSozinho,
  ligarContaDoBanco,
  sincronizarConexao,
} from "@/app/acoes-bancos";
import type { ContaBancaria, Instituicao, TransacaoDoBanco } from "@/lib/bancos/tipos";
import { resumoDoBanco } from "@/lib/bancos/resumo";
import { dataCurta, formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { Folha } from "@/components/ui/Folha";
import { useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";

export interface ContaDaConexao extends ContaBancaria {
  saldo: { centavos: number; data: string } | null;
  /** Conta do Saldo ligada a ela */
  ligada: { id: string; nome: string } | null;
}
export interface ConexaoVista {
  id: string;
  instituicao: string;
  simulado: boolean;
  contas: ContaDaConexao[];
  erro: string | null;
  ultima: string | null;
  /** Quando o provedor leu o banco, e de quanto em quanto tempo ele lê */
  lidoEm: string | null;
  ritmo: string | null;
  /** Gastos novos viram lançamento sem esperar a conciliação */
  lancaSozinho: boolean;
}

export function AvisoSimulado({ className = "" }: { className?: string }) {
  return (
    <p role="note" className={`border-borda bg-superficie-2 flex items-start gap-2.5 rounded-lg border p-3 text-[13.5px] ${className}`}>
      <FlaskConical className="text-alerta mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <strong className="font-semibold">Ambiente simulado.</strong> Estes bancos não existem e os dados são inventados. Nada aqui se conecta a um banco de
        verdade.
      </span>
    </p>
  );
}

export function NovaConexao({ instituicoes }: { instituicoes: (Instituicao & { conectada: boolean })[] }) {
  const { podeEditar } = useApp();
  const { pendente, rodar } = useAcao();
  const [aberta, setAberta] = useState(false);
  if (!podeEditar) return null;
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberta(true)}>
        <Link2 className="size-4" aria-hidden /> Conectar instituição
      </button>
      <Folha aberta={aberta} onFechar={() => setAberta(false)} titulo="Conectar instituição">
        <div className="space-y-3 px-5 pb-5 md:px-6">
          <AvisoSimulado />
          <ul className="divide-borda border-borda divide-y rounded-lg border">
            {instituicoes.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2.5">
                <Landmark className="text-texto-2 size-5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 text-[14px] font-medium">{i.nome}</span>
                <button
                  type="button"
                  className="btn btn-secundario btn-sm"
                  aria-label={`Conectar ${i.nome}`}
                  disabled={pendente || i.conectada}
                  onClick={() =>
                    rodar(
                      () => conectarInstituicao(i.id),
                      `${i.nome} conectado. Agora ligue as contas`,
                      () => setAberta(false),
                    )
                  }
                >
                  {i.conectada ? "Conectada" : "Conectar"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Folha>
    </>
  );
}

/** Pluggy: a pessoa autoriza o banco no Pluggy Passport e traz o código da conexão. */
export function NovaPorCodigo() {
  const { podeEditar } = useApp();
  const { pendente, rodar } = useAcao();
  const [aberta, setAberta] = useState(false);
  const [codigo, setCodigo] = useState("");
  if (!podeEditar) return null;
  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberta(true)}>
        <Link2 className="size-4" aria-hidden /> Conectar banco
      </button>
      <Folha aberta={aberta} onFechar={() => setAberta(false)} titulo="Conectar banco">
        <form
          className="space-y-4 px-5 pb-5 text-[14px] md:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            rodar(
              () => conectarInstituicao(codigo),
              "Banco conectado. Agora ligue as contas",
              () => {
                setAberta(false);
                setCodigo("");
              },
            );
          }}
        >
          <ol className="text-texto-2 list-decimal space-y-1.5 pl-5">
            <li>
              Conecte o banco no{" "}
              <a href="https://passport.pluggy.ai" target="_blank" rel="noreferrer" className="text-marca underline">
                Pluggy Passport
              </a>
              .
            </li>
            <li>Em Acesso à API, marque essa conexão para compartilhar.</li>
            <li>Copie o código dela (itemId) e cole aqui.</li>
          </ol>
          <label className="block">
            <span className="rotulo">Código da conexão</span>
            <input
              className="campo mt-1"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              required
              maxLength={60}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="00000000-0000-0000-0000-000000000000"
            />
          </label>
          <p className="text-texto-2 text-[13px]">O Saldo só lê saldo e movimentações. Ele não vê a sua senha do banco e não faz pagamentos.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setAberta(false)}>
              Voltar
            </button>
            <button className="btn btn-primario" disabled={pendente}>
              {pendente ? "Conectando…" : "Conectar"}
            </button>
          </div>
        </form>
      </Folha>
    </>
  );
}

export function Conexao({ c, livres }: { c: ConexaoVista; livres: { id: string; nome: string }[] }) {
  const { podeEditar, toast } = useApp();
  const { pendente, rodar } = useAcao();
  const [sincronizando, iniciar] = useTransition();
  const [ligando, setLigando] = useState<{ conta: ContaDaConexao; destino: string } | null>(null);
  const [consulta, setConsulta] = useState<ContaDaConexao | null>(null);
  const [desconectando, setDesconectando] = useState(false);
  const ligadas = c.contas.filter((x) => x.ligada).length;

  const sincronizar = () =>
    iniciar(async () => {
      const r = await semQueda(() => sincronizarConexao(c.id));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      if (r.falhas.length) return toast({ mensagem: r.falhas.join(" · "), tipo: "erro", duracao: 9000 });
      if (r.lancadas) return toast({ mensagem: resumoDoBanco(r.importadas, r.lancadas) });
      if (!r.importadas && !r.comErro)
        return toast({ mensagem: c.lidoEm ? `Nada novo. O banco foi lido pela última vez em ${c.lidoEm}` : "Nada novo no banco", duracao: 7000 });
      toast({
        mensagem: `${r.importadas} ${r.importadas === 1 ? "transação nova" : "transações novas"}, ${r.ignoradas} já ${r.ignoradas === 1 ? "estava" : "estavam"} aqui${r.comErro ? `, ${r.comErro} com erro` : ""}`,
      });
    });

  return (
    <section aria-label={c.instituicao} className="solta">
      <div className="border-borda flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-[15px] font-semibold">{c.instituicao}</h2>
          <p className="text-texto-3 text-[12.5px]">{c.ultima ? `Última sincronização: ${c.ultima}` : "Ainda não sincronizada"}</p>
        </div>
        {c.simulado && (
          <span className="selo" data-tom="alerta">
            Ambiente simulado
          </span>
        )}
        {podeEditar && (
          <>
            <button type="button" className="btn btn-secundario btn-sm" disabled={sincronizando || pendente || ligadas === 0} onClick={sincronizar}>
              <RefreshCw className={`size-4 ${sincronizando ? "animate-spin" : ""}`} aria-hidden /> {sincronizando ? "Sincronizando…" : "Sincronizar"}
            </button>
            <button type="button" className="btn btn-fantasma btn-sm" disabled={pendente || sincronizando} onClick={() => setDesconectando(true)}>
              <Unplug className="size-4" aria-hidden /> Desconectar
            </button>
          </>
        )}
      </div>
      {c.ritmo && (
        <p className="text-texto-2 border-borda border-b py-3 text-[13px]">
          {c.lidoEm && <b className="text-texto font-medium">Banco lido em {c.lidoEm}. </b>}A leitura acontece {c.ritmo}: uma compra de hoje pode aparecer só
          amanhã.
        </p>
      )}
      {c.erro && (
        <p role="alert" className="text-perigo pt-3 text-[13.5px]">
          {c.erro}
        </p>
      )}
      <ul className="divide-borda divide-y">
        {c.contas.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <span className="min-w-0 flex-1 basis-52">
              <span className="block text-[14px] font-medium">
                {x.nome} {x.final && <span className="text-texto-3 font-normal">final {x.final}</span>}
              </span>
              <span className="text-texto-2 block text-[12.5px]">
                {x.ligada ? (
                  <>
                    Ligada a{" "}
                    <Link href={`/contas/${x.ligada.id}`} className="text-marca underline">
                      {x.ligada.nome}
                    </Link>
                  </>
                ) : (
                  "Ainda não ligada a uma conta do Saldo"
                )}
              </span>
              {x.tipo === "cartao" && (
                <span className="text-texto-2 block text-[12.5px]">
                  {!x.ligada && <b className="text-alerta font-medium">Enquanto não for ligado, as compras no crédito não chegam ao Saldo. </b>}
                  As compras dos cartões virtuais e adicionais vêm junto, por isso o final pode ser outro.
                </span>
              )}
            </span>
            <span className="valor text-[14px] font-medium">{x.saldo ? formatarBRL(x.saldo.centavos) : x.tipo === "cartao" ? "" : "Saldo indisponível"}</span>
            <span className="flex gap-1">
              <button type="button" className="btn btn-fantasma btn-sm" aria-label={`Ver transações de ${x.nome}`} onClick={() => setConsulta(x)}>
                <List className="size-4" aria-hidden /> Transações
              </button>
              {podeEditar &&
                (x.ligada ? (
                  <button
                    type="button"
                    className="btn btn-fantasma btn-icone size-11 md:size-8"
                    aria-label={`Desligar ${x.nome} de ${x.ligada.nome}`}
                    data-dica="Desligar"
                    disabled={pendente}
                    onClick={() => rodar(() => desligarContaDoBanco(x.ligada!.id), "Conta desligada. O que já veio continua aqui")}
                  >
                    <Link2Off className="size-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secundario btn-sm"
                    aria-label={`Ligar ${x.nome}`}
                    onClick={() => setLigando({ conta: x, destino: "" })}
                  >
                    <Link2 className="size-4" aria-hidden /> {x.tipo === "cartao" ? "Ligar cartão" : "Ligar"}
                  </button>
                ))}
            </span>
          </li>
        ))}
        {!c.simulado && c.contas.length > 0 && !c.contas.some((x) => x.tipo === "cartao") && (
          <li className="text-texto-2 py-3 text-[13px]">
            Nenhum cartão de crédito veio nesta conexão. Se você tem um, confira no Pluggy Passport se ele foi autorizado junto com a conta.
          </li>
        )}
      </ul>

      {podeEditar && ligadas > 0 && (
        <label className="border-borda flex min-h-11 cursor-pointer items-center justify-between gap-4 border-t py-3">
          <span>
            <span className="block text-[14px] font-medium">Lançar gastos novos sozinho</span>
            <span className="text-texto-2 block text-[13px]">
              Entram já com a categoria sugerida. O que parecer repetido e o dinheiro que entrar esperam na Conciliação.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="size-5 shrink-0 accent-[var(--marca)]"
            checked={c.lancaSozinho}
            disabled={pendente || sincronizando}
            onChange={(e) => {
              const ligar = e.target.checked;
              rodar(
                () => lancarSozinho(c.id, ligar),
                ligar ? "Ligado. Vale para os gastos de hoje em diante" : "Desligado. Tudo volta a esperar na Conciliação",
              );
            }}
          />
        </label>
      )}

      <Folha aberta={!!ligando} onFechar={() => setLigando(null)} titulo="Ligar conta">
        {ligando && (
          <form
            className="space-y-4 px-5 pb-5 md:px-6"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(
                () => ligarContaDoBanco(c.id, ligando.conta.id, ligando.destino || null),
                (r) =>
                  r.porCompra
                    ? "Cartão ligado. Cada compra passa a contar, e a fatura não conta de novo. Agora sincronize"
                    : "Conta ligada. Sincronize para trazer as transações",
                () => setLigando(null),
              );
            }}
          >
            <p className="text-[14px]">
              As transações de {ligando.conta.nome}
              {ligando.conta.final && ` final ${ligando.conta.final}`} vão para:
            </p>
            <label className="block">
              <span className="rotulo">Conta do Saldo</span>
              <select className="campo mt-1" value={ligando.destino} onChange={(e) => setLigando({ ...ligando, destino: e.target.value })}>
                <option value="">Criar uma conta nova</option>
                {livres.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
            {ligando.conta.tipo === "cartao" && (
              <p className="text-texto-2 text-[13px]">
                Seus gastos passam a contar cada compra do cartão. O pagamento da fatura não conta de novo. Dá para mudar em Ajustes.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secundario" onClick={() => setLigando(null)}>
                Voltar
              </button>
              <button className="btn btn-primario" disabled={pendente}>
                {pendente ? "Ligando…" : "Ligar conta"}
              </button>
            </div>
          </form>
        )}
      </Folha>

      <Folha aberta={desconectando} onFechar={() => setDesconectando(false)} titulo="Desconectar instituição">
        <div className="space-y-4 px-5 pb-5 md:px-6">
          <p className="text-[14px]">
            O Saldo para de buscar transações em {c.instituicao}. As contas, os extratos e os lançamentos que já vieram continuam aqui.
            {!c.simulado && " Para encerrar também a autorização, remova a conexão no Pluggy Passport."}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" onClick={() => setDesconectando(false)}>
              Voltar
            </button>
            <button
              type="button"
              className="btn btn-perigo"
              disabled={pendente}
              onClick={() =>
                rodar(
                  () => desconectarInstituicao(c.id),
                  `${c.instituicao} desconectado`,
                  () => setDesconectando(false),
                )
              }
            >
              Desconectar
            </button>
          </div>
        </div>
      </Folha>

      <Folha
        aberta={!!consulta}
        onFechar={() => setConsulta(null)}
        titulo={consulta ? `${consulta.nome}${consulta.final && ` final ${consulta.final}`}` : "Transações"}
        lado="lado"
      >
        {consulta && <Consulta key={consulta.id} conexaoId={c.id} contaId={consulta.id} simulado={c.simulado} />}
      </Folha>
    </section>
  );
}

/** Transações como estão no banco, 25 por vez. Só consulta. */
function Consulta({ conexaoId, contaId, simulado }: { conexaoId: string; contaId: string; simulado: boolean }) {
  const [itens, setItens] = useState<TransacaoDoBanco[] | null>(null);
  const [proximo, setProximo] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<{ de: string; ate: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const buscar = (cursor: string | null) =>
    iniciar(async () => {
      const r = await semQueda(() => consultarTransacoes(conexaoId, contaId, cursor));
      if (!r.ok) return setErro(r.erro);
      setErro(null);
      setItens((l) => [...(cursor ? (l ?? []) : []), ...r.itens]);
      setProximo(r.proximo);
      setPeriodo({ de: r.de, ate: r.ate });
    });

  return (
    <div className="space-y-3 px-5 pb-5 md:px-6">
      {simulado && <AvisoSimulado />}
      {periodo && (
        <p className="text-texto-2 text-[13px]" aria-live="polite">
          {formatarData(periodo.de)} a {formatarData(periodo.ate)} · {itens?.length ?? 0} {proximo ? "carregadas até agora" : "transações"}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-perigo text-[13.5px]">
          {erro}
        </p>
      )}
      {itens?.length === 0 && <p className="text-texto-2 text-[14px]">Nenhuma transação nesse período.</p>}
      {!!itens?.length && (
        <ul className="divide-borda divide-y">
          {itens.map((t) => (
            <li key={t.id} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
              <span className="min-w-0">
                <span className="block truncate">{t.descricao ?? "Sem descrição"}</span>
                <span className="text-texto-3 text-[12px]">{dataCurta(t.data)}</span>
              </span>
              <span className={`valor shrink-0 ${(t.valorCentavos ?? 0) > 0 ? "text-entrada" : ""}`}>{formatarBRL(t.valorCentavos ?? 0, { sinal: true })}</span>
            </li>
          ))}
        </ul>
      )}
      {(itens === null || proximo || erro) && (
        <button type="button" className="btn btn-secundario w-full" disabled={pendente} onClick={() => buscar(itens === null ? null : proximo)}>
          {pendente ? "Buscando…" : erro ? "Tentar de novo" : itens === null ? "Buscar no banco" : "Carregar mais"}
        </button>
      )}
    </div>
  );
}
