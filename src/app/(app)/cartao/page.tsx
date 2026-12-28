import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { FiosDasParcelas } from "@/components/planejar/FiosDasParcelas";
import "@/components/planejar/planejar.css";
import { Destaque } from "@/components/ui/Destaque";
import { Dobra } from "@/components/ui/Dobra";
import { DiasDoCartao } from "@/components/planejar/DiasDoCartao";
import { ListaTransacoes } from "@/components/transacoes/ListaTransacoes";
import { MarcarCredito } from "@/components/planejar/MarcarCredito";
import { exigirComDados, lerCartao, lerTransacoes } from "@/lib/dados";
import { comprasDoCartao, montarCartao, prazoParaPagar, vencimentoDe, fechamentoDe } from "@/lib/financas/cartao";
import { dataCurta, hojeISO, prazo, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { fiosDoCartao } from "@/lib/financas/fios";
import { rotuloMes } from "@/lib/financas/periodo";

export const metadata: Metadata = { title: "Cartão de crédito" };

async function Conteudo() {
  await io(); // o relógio só depois daqui
  const hoje = hojeISO();
  const {
    perfil,
    papel,
    dados: [{ movs, cartoes }, recentes],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      lerCartao(supabase, hoje),
      lerTransacoes(supabase, (q) =>
        q
          .is("forma_pagamento", null)
          .eq("tipo", "saida")
          .eq("status", "pago")
          .eq("eh_pagamento_fatura", false)
          .gte("data", somarDias(hoje, -45))
          .lte("data", hoje),
      ),
    ]),
  );
  // Numa conta de cartão já se sabe como foi pago.
  const semForma = papel === "visualizador" ? [] : recentes.filter((t) => !t.contaId || !cartoes.has(t.contaId));
  const { cartao_dia_fechamento: fechamento, cartao_dia_vencimento: vencimento, modo_cartao: modo } = perfil;
  const c = montarCartao({ compras: comprasDoCartao(movs, cartoes), fechamento, vencimento, hoje });
  const porId = new Map(movs.map((t) => [t.id, t]));
  const dia = (iso: string) => dataCurta(iso, hoje);
  const nomeDa = (f: { fecha: string }) => {
    // Sem o fechamento, a "fatura" que fecha no dia 1º é o mês anterior a ele.
    const mes = c.porMes ? somarDias(f.fecha, -1).slice(0, 7) : (vencimento && fechamento ? vencimentoDe(f.fecha, vencimento) : f.fecha).slice(0, 7);
    return rotuloMes(mes);
  };
  const fios = fiosDoCartao(c);
  const nada = !c.aberta.compras.length && !c.fechada && !c.proximas.length;

  return (
    <div className="mx-auto max-w-[900px] space-y-12">
      <h1 className="titulo-pagina">Cartão de crédito</h1>

      <Destaque rotulo={c.porMes ? `No cartão em ${nomeDa(c.aberta).toLowerCase()}` : "Fatura aberta"} centavos={c.aberta.total}>
        {!c.porMes && (
          <p>
            Fecha {prazo(c.aberta.fecha, hoje)}, em {dia(c.aberta.fecha)}
            {c.aberta.vence && <>, e vence em {dia(c.aberta.vence)}</>}.
          </p>
        )}
        {c.fechada && (
          <p className="text-texto mt-1">
            A que fechou em {dia(c.fechada.fecha)} é de <b className="valor font-semibold">{formatarBRL(c.fechada.total)}</b> e vence{" "}
            {prazo(c.fechada.vence!, hoje)}, em {dia(c.fechada.vence!)}.
          </p>
        )}
        {c.aberta.parcelado > 0 && (
          <p>
            <span className="valor">{formatarBRL(c.aberta.parcelado)}</span> são parcelas.
          </p>
        )}
      </Destaque>

      {fios && (
        <section className="painel" aria-labelledby="titulo-proximas">
          <h2 id="titulo-proximas" className="titulo-secao">
            Já comprometido nos próximos meses
          </h2>
          <FiosDasParcelas dados={fios} nomes={fios.meses.map(nomeDa)} comprometido={c.comprometido} />
        </section>
      )}

      <div>
        {semForma.length > 0 && (
          <MarcarCredito
            gastos={semForma.map((t) => ({ id: t.id, data: t.data!, descricao: t.descricao, valorCentavos: t.valorCentavos }))}
            hoje={hoje}
            aberto={nada}
          />
        )}
        {fechamento && vencimento && (
          <Dobra titulo="Melhor dia para comprar" valor={dia(c.melhorDia!)}>
            <p className="text-[16px] text-pretty">
              Comprando hoje, você paga em <b className="font-semibold">{dia(vencimentoDe(fechamentoDe(hoje, fechamento), vencimento))}</b>, daqui a{" "}
              {prazoParaPagar(hoje, fechamento, vencimento)} dias. A partir de <b className="font-semibold">{dia(c.melhorDia!)}</b>, a compra só vence em{" "}
              {dia(vencimentoDe(fechamentoDe(c.melhorDia!, fechamento), vencimento))}: {prazoParaPagar(c.melhorDia!, fechamento, vencimento)} dias para pagar.
            </p>
            <p className="text-texto-2 mt-2 text-[14px]">Alguns bancos fecham um dia antes quando cai no fim de semana. Confira no aplicativo do cartão.</p>
          </Dobra>
        )}
        <Dobra
          titulo="Dias do cartão"
          valor={fechamento ? `Fecha dia ${fechamento}${vencimento ? `, vence dia ${vencimento}` : ""}` : "Falta informar"}
          tom={fechamento ? "" : "text-alerta"}
          aberta={!fechamento}
        >
          {!fechamento && <p className="text-texto-2 text-[15px]">Com os dois dias, o site separa as compras por fatura e mostra o melhor dia para comprar.</p>}
          <DiasDoCartao key={`${fechamento}-${vencimento}`} />
        </Dobra>
        <Dobra titulo={c.porMes ? "Compras do mês" : "Compras desta fatura"} valor={c.aberta.compras.length || "Nenhuma"}>
          {c.aberta.compras.length ? (
            <ListaTransacoes transacoes={c.aberta.compras.map((x) => porId.get(x.id)!)} hoje={hoje} modo={modo} />
          ) : (
            <p className="text-texto-2 text-[15px]">
              Ao lançar, escolha <b className="font-medium">Crédito</b> na forma de pagamento, ou{" "}
              <Link href="/contas" className="underline">
                use uma conta do tipo cartão
              </Link>
              . Compra em várias vezes também aparece aqui, mês a mês.
            </p>
          )}
        </Dobra>
      </div>
    </div>
  );
}

export default function PaginaCartao() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
