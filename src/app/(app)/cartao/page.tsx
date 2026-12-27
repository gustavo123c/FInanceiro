import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { DiasDoCartao } from "@/components/planejar/DiasDoCartao";
import { ListaTransacoes } from "@/components/transacoes/ListaTransacoes";
import { MarcarCredito } from "@/components/planejar/MarcarCredito";
import { exigirComDados, lerCartao, lerTransacoes } from "@/lib/dados";
import { comprasDoCartao, montarCartao, prazoParaPagar, vencimentoDe, fechamentoDe, type Fatura } from "@/lib/financas/cartao";
import { dataCurta, hojeISO, prazo, somarDias } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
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
  const nomeDa = (f: Fatura) => {
    // Sem o fechamento, a "fatura" que fecha no dia 1º é o mês anterior a ele.
    const mes = c.porMes ? somarDias(f.fecha, -1).slice(0, 7) : (f.vence ?? f.fecha).slice(0, 7);
    return rotuloMes(mes);
  };
  const maior = Math.max(1, ...c.proximas.map((f) => f.total));
  const nada = !c.aberta.compras.length && !c.fechada && !c.proximas.length;

  return (
    <div className="mx-auto max-w-[1000px] space-y-7">
      <div>
        <h1 className="titulo-pagina">Cartão de crédito</h1>
        <p className="text-texto-2 text-[13px]">Os gastos marcados como crédito ou lançados numa conta de cartão.</p>
      </div>

      <section className="painel" aria-labelledby="titulo-aberta">
        <h2 id="titulo-aberta" className="titulo-secao">
          {c.porMes ? `No cartão em ${nomeDa(c.aberta).toLowerCase()}` : "Fatura aberta"}
        </h2>
        <p className="valor mt-2 text-[40px] leading-tight font-semibold tracking-tight">{formatarBRL(c.aberta.total)}</p>
        {!c.porMes && (
          <p className="text-texto-2 mt-1 text-[14px]">
            Fecha {prazo(c.aberta.fecha, hoje)}, em {dia(c.aberta.fecha)}
            {c.aberta.vence && <>, e vence em {dia(c.aberta.vence)}</>}.
          </p>
        )}
        {c.aberta.parcelado > 0 && (
          <p className="text-texto-2 mt-1 text-[14px]">
            <span className="valor">{formatarBRL(c.aberta.parcelado)}</span> são parcelas.
          </p>
        )}
        {c.fechada && (
          <p className="border-borda mt-4 border-t pt-3 text-[15px]">
            A fatura que fechou em {dia(c.fechada.fecha)} é de <b className="valor font-semibold">{formatarBRL(c.fechada.total)}</b> e vence{" "}
            {prazo(c.fechada.vence!, hoje)}, em {dia(c.fechada.vence!)}.
          </p>
        )}
      </section>

      {fechamento && vencimento && (
        <section className="painel" aria-labelledby="titulo-quando">
          <h2 id="titulo-quando" className="titulo-secao">
            Melhor dia para comprar
          </h2>
          <p className="mt-2 text-[16px] text-pretty">
            Comprando hoje, você paga em <b className="font-semibold">{dia(vencimentoDe(fechamentoDe(hoje, fechamento), vencimento))}</b>, daqui a{" "}
            {prazoParaPagar(hoje, fechamento, vencimento)} dias. A partir de <b className="font-semibold">{dia(c.melhorDia!)}</b>, a compra só vence em{" "}
            {dia(vencimentoDe(fechamentoDe(c.melhorDia!, fechamento), vencimento))}: {prazoParaPagar(c.melhorDia!, fechamento, vencimento)} dias para pagar.
          </p>
          <p className="text-texto-3 mt-2 text-[12px]">Alguns bancos fecham um dia antes quando cai no fim de semana. Confira no aplicativo do cartão.</p>
        </section>
      )}

      <section className="painel" aria-labelledby="titulo-proximas">
        <h2 id="titulo-proximas" className="titulo-secao">
          Já comprometido nos próximos meses
        </h2>
        {c.proximas.length ? (
          <>
            <p className="text-texto-2 mt-1 text-[14px]">
              <span className="valor text-texto font-medium">{formatarBRL(c.comprometido)}</span> em compras que ainda vão cair.
            </p>
            <ul className="divide-borda mt-2 divide-y">
              {c.proximas.map((f) => (
                <li key={f.fecha} className="py-3">
                  <div className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span>{nomeDa(f)}</span>
                    <span className="valor font-medium">{formatarBRL(f.total)}</span>
                  </div>
                  <div className="bg-superficie-2 mt-2 h-1.5 rounded-full" aria-hidden>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(2, (Math.max(0, f.total) / maior) * 100)}%`, background: "var(--marca)" }}
                    />
                  </div>
                  <p className="text-texto-3 mt-1.5 truncate text-[12px]">{f.compras.map((x) => x.descricao).join(" · ")}</p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-texto-2 mt-2 text-[14px]">Nenhuma parcela para os próximos meses. Ao lançar uma compra em várias vezes, ela aparece aqui.</p>
        )}
      </section>

      {semForma.length > 0 && (
        <MarcarCredito
          gastos={semForma.map((t) => ({ id: t.id, data: t.data!, descricao: t.descricao, valorCentavos: t.valorCentavos }))}
          hoje={hoje}
          aberto={nada}
        />
      )}

      <section className="painel" aria-labelledby="titulo-dias">
        <h2 id="titulo-dias" className="titulo-secao">
          {fechamento ? "Dias do cartão" : "Diga quando a fatura fecha"}
        </h2>
        {!fechamento && (
          <p className="text-texto-2 mt-1 text-[14px]">Com os dois dias, o site separa as compras por fatura e mostra o melhor dia para comprar.</p>
        )}
        <DiasDoCartao key={`${fechamento}-${vencimento}`} />
      </section>

      <section aria-labelledby="titulo-compras">
        <h2 id="titulo-compras" className="titulo-secao mb-3">
          {c.porMes ? "Compras do mês" : "Compras desta fatura"}
        </h2>
        {c.aberta.compras.length ? (
          <ListaTransacoes transacoes={c.aberta.compras.map((x) => porId.get(x.id)!)} hoje={hoje} modo={modo} />
        ) : (
          <p className="text-texto-2 text-[14px]">
            Nenhuma compra no crédito ainda.{" "}
            {nada && (
              <>
                Ao lançar, escolha <b className="font-medium">Crédito</b> na forma de pagamento, ou{" "}
                <Link href="/contas" className="underline">
                  use uma conta do tipo cartão
                </Link>
                .
              </>
            )}
          </p>
        )}
      </section>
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
