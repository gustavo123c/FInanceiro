"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Link2, Link2Off, List, RefreshCw, Unplug } from "lucide-react";
import { desconectarInstituicao, desligarContaDoBanco, lancarSozinho, sincronizarConexao } from "@/app/acoes-bancos";
import { resumoDoBanco } from "@/lib/bancos/resumo";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { Folha } from "@/components/ui/Folha";
import { useAcao } from "@/components/ajustes/comum";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";
import { Consulta } from "./Consulta";
import { FormLigar } from "./FormLigar";
import type { ConexaoVista, ContaDaConexao } from "./tipos";

export function Conexao({ c, livres }: { c: ConexaoVista; livres: { id: string; nome: string }[] }) {
  const { podeEditar, toast } = useApp();
  const { pendente, rodar } = useAcao();
  const [sincronizando, iniciar] = useTransition();
  const [ligando, setLigando] = useState<ContaDaConexao | null>(null);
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
                  <button type="button" className="btn btn-secundario btn-sm" aria-label={`Ligar ${x.nome}`} onClick={() => setLigando(x)}>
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
        {ligando && <FormLigar key={ligando.id} conexaoId={c.id} conta={ligando} livres={livres} onFechar={() => setLigando(null)} />}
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
