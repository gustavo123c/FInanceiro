"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Pencil } from "lucide-react";
import { ignorarItens, reabrirItens } from "@/app/acoes-contas";
import { BotaoDocumentos } from "@/components/app/Anexos";
import { useApp } from "@/components/app/contexto";
import type { DadosConciliacao } from "@/lib/dados";
import { formatarData } from "@/lib/financas/datas";
import { nomeMes } from "@/lib/financas/periodo";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { EnviarExtrato } from "./EnviarExtrato";
import { HistoricoSincronizacoes } from "./Historico";
import { SaldoInicial } from "./SaldoInicial";
import { DeAntes, plural, QuadrosDaConta, QuadrosDoCartao } from "./PecasConciliacao";
import { Conferidos, ExtratosImportados, Recusadas } from "./JaResolvidos";
import { useRodar } from "./rodar";
import { separar } from "./separar";
import { AvisoSaldoInicial } from "./AvisoSaldoInicial";
import { BlocoFaltam } from "./BlocoFaltam";
import { BlocoPares } from "./BlocoPares";
import { BlocoSobram } from "./BlocoSobram";

/** Confere uma conta com o extrato: o que bate, o que falta lançar e o que só existe aqui. */
export function Conciliacao({
  conta,
  extratos,
  pendentes,
  conferidos,
  candidatos,
  negados,
  historico,
  saldoSugerido,
  gastoNoMes,
  desde,
  hoje,
}: DadosConciliacao & { hoje: string }) {
  const { podeEditar, toast } = useApp();
  const [ocupado, rodar] = useRodar();
  const [saldoAberto, setSaldoAberto] = useState(false);
  const [comAntigos, setComAntigos] = useState(false);

  const { pares, antigos, faltam, recusadas, sobram } = useMemo(
    () => separar({ conta, extratos, pendentes, candidatos, negados, desde }, comAntigos),
    [conta, extratos, pendentes, candidatos, negados, desde, comAntigos],
  );
  const ultimo = extratos[0];
  const cartao = conta.tipo === "cartao";
  const compras = pendentes.filter((i) => i.valorCentavos < 0);

  const ignorar = (lista: string[]) =>
    rodar(
      () => ignorarItens(lista),
      () =>
        toast({
          mensagem: plural(lista.length, "item ignorado", "itens ignorados"),
          acao: { rotulo: "Desfazer", executar: () => rodar(() => reabrirItens(lista)) },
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
        <AvisoSaldoInicial contaId={conta.id} sugerido={saldoSugerido} ocupado={ocupado} rodar={rodar} onInformar={() => setSaldoAberto(true)} />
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

      <BlocoPares pares={pares} ocupado={ocupado} rodar={rodar} />
      <BlocoFaltam faltam={faltam} contaId={conta.id} cartao={cartao} ocupado={ocupado} rodar={rodar} onIgnorar={ignorar} />

      {ultimo && pendentes.length === 0 && (
        <div className="dobra flex items-center gap-3 pt-4 text-[14px]">
          <Check className="text-entrada size-5 shrink-0" aria-hidden />
          <p>Todos os itens do extrato estão conferidos.</p>
        </div>
      )}

      {sobram.length > 0 && <BlocoSobram sobram={sobram} contaId={conta.id} de={ultimo.inicio} ate={ultimo.fim} />}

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
