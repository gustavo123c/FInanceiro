import { io } from "next/cache";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Filtros } from "@/components/gerencial/Filtros";
import { GraficoFluxo } from "@/components/graficos/GraficoFluxo";
import { Destaque } from "@/components/ui/Destaque";
import { ComoFunciona, Dobra } from "@/components/ui/Dobra";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { exigirComDados, modoDoCartao } from "@/lib/dados";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { agrupar, type Contas, type Folego, type LinhaGrupo } from "@/lib/financas/gerencial";
import { carregarFolego, carregarGerencial, DIAS_FOLEGO, lerFiltroGerencial } from "@/lib/gerencial-dados";

export const metadata: Metadata = { title: "Painel executivo" };

const contas = (n: number) => `${n} ${n === 1 ? "conta" : "contas"}`;

/** Um total do período: o que já aconteceu e, embaixo, o que ainda está previsto. */
function Total({ rotulo, valor, detalhe, tom = "" }: { rotulo: string; valor: number; detalhe?: string; tom?: string }) {
  return (
    <div className="linha-resumo">
      <dt className="min-w-0 flex-1 text-[15px]">
        {rotulo}
        {detalhe && <span className="text-texto-3 valor block text-[13px]">{detalhe}</span>}
      </dt>
      <dd className={`valor text-[17px] font-medium ${tom}`}>{formatarBRL(valor)}</dd>
    </div>
  );
}

function Vencimento({ titulo, c, href, alerta }: { titulo: string; c: Contas; href: string; alerta?: boolean }) {
  if (!c.quantidade) return null;
  return (
    <Link href={href} className="toque flex min-h-14 items-center gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{titulo}</span>
        <span className="text-texto-3 text-[12.5px]">{contas(c.quantidade)}</span>
      </span>
      <span className={`valor text-[15px] font-medium ${alerta ? "text-perigo" : ""}`}>{formatarBRL(c.total)}</span>
      <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
    </Link>
  );
}

function Folegos({ cenarios }: { cenarios: Folego[] }) {
  const falta = cenarios.find((c) => c.negativoEm);
  // Sem nada a receber, atraso de cliente não muda o caixa: três linhas iguais viram uma.
  const semEfeito = cenarios.every((c) => c.menor === cenarios[0].menor && c.menorEm === cenarios[0].menorEm);
  return (
    <Dobra
      titulo="Fôlego do caixa"
      valor={
        cenarios[0].negativoEm ? `Falta em ${formatarData(cenarios[0].negativoEm).slice(0, 5)}` : falta ? "Falta se atrasarem" : `Aguenta ${DIAS_FOLEGO} dias`
      }
      tom={cenarios[0].negativoEm ? "text-perigo" : falta ? "text-alerta" : ""}
    >
      <p className="text-texto-2 text-[15px]">
        {cenarios[0].negativoEm
          ? `Com o que está previsto, falta dinheiro a partir de ${formatarData(cenarios[0].negativoEm)}.`
          : falta
            ? `O caixa aguenta os próximos ${DIAS_FOLEGO} dias, mas não se os clientes atrasarem ${falta.atraso} dias.`
            : `O caixa aguenta os próximos ${DIAS_FOLEGO} dias${semEfeito ? "" : ", mesmo se os clientes atrasarem 30 dias"}.`}
      </p>
      <dl className="mt-1">
        {(semEfeito ? cenarios.slice(0, 1) : cenarios).map((c) => (
          <Total
            key={c.atraso}
            rotulo={semEfeito ? "Menor saldo previsto" : c.atraso ? `Se atrasarem ${c.atraso} dias` : "Se todos pagarem em dia"}
            detalhe={`${semEfeito ? "Em" : "Menor saldo, em"} ${formatarData(c.menorEm)}`}
            valor={c.menor}
            tom={c.menor < 0 ? "text-perigo" : ""}
          />
        ))}
      </dl>
      <ComoFunciona>Conta vencida e não paga entra como se fosse hoje. Só vale o que já está lançado.</ComoFunciona>
    </Dobra>
  );
}

function Despesas({ titulo, grupos, href }: { titulo: string; grupos: LinhaGrupo[]; href: string }) {
  const total = (g: LinhaGrupo) => g.despesas.realizado + g.despesas.previsto;
  const lista = grupos
    .filter((g) => total(g) > 0)
    .sort((a, b) => total(b) - total(a))
    .slice(0, 6);
  const maior = Math.max(1, ...lista.map(total));
  const parte = (v: number) => ({ width: `${(Math.max(0, v) / maior) * 100}%` });
  return (
    <Dobra titulo={titulo} valor={lista[0]?.nome ?? "Nenhuma"}>
      <ul className="space-y-3">
        {lista.map((g) => (
          <li key={g.id ?? "sem"}>
            <p className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 truncate">{g.nome}</span>
              <span className="valor shrink-0">{formatarBRL(total(g))}</span>
            </p>
            <span className="mt-1.5 flex h-1.5 gap-0.5" aria-hidden>
              <span className="bg-marca h-full rounded-full" style={parte(g.despesas.realizado)} />
              <span className="bg-marca h-full rounded-full opacity-40" style={parte(g.despesas.previsto)} />
            </span>
          </li>
        ))}
      </ul>
      <Link href={href} className="text-marca mt-2 inline-flex min-h-11 items-center text-[15px] font-medium hover:underline">
        Ver no relatório
      </Link>
    </Dobra>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/painel">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só vale depois daqui: a partir deste ponto roda a cada visita
  const hoje = hojeISO();
  const lido = lerFiltroGerencial(sp, hoje);
  const semSaldo = !!(lido.recorte.categoria || lido.recorte.centro || lido.recorte.empreendimento);
  const {
    empresa,
    dados: [d, folego],
  } = await exigirComDados((u) =>
    Promise.all([
      carregarGerencial(u.supabase, lido.filtro, modoDoCartao(), hoje),
      semSaldo ? null : carregarFolego(u.supabase, lido.recorte, modoDoCartao(), hoje),
    ]),
  );
  const { resumo: r, vencidasAntes: antes } = d;
  const relatorio = (rel: string) => {
    const q = new URLSearchParams(lido.params);
    q.set("rel", rel);
    return `/relatorios?${q}`;
  };
  const nAntes = antes.pagar.quantidade + antes.receber.quantidade;
  const resultado = r.resultado.realizado;
  const nVencem = [r.pagarVencidas, r.pagarAVencer, r.receberVencidas, r.receberAVencer].reduce((s, c) => s + c.quantidade, 0);
  const porCentro = agrupar(d.linhas, "centro");
  const temFluxo = d.fluxo.faixas.some((f) => [f.entradas, f.saidas].some((p) => p.realizado || p.previsto));
  const temCentros = porCentro.some((g) => g.id);

  const atrasadas = r.pagarVencidas.quantidade + r.receberVencidas.quantidade + nAntes;

  return (
    <div className="mx-auto max-w-[1000px] space-y-12">
      <header>
        <div className="flex items-center justify-between gap-4">
          <h1 className="titulo-pagina">Painel executivo</h1>
          <BotaoImprimir />
        </div>
        <p className="somente-impressao">
          {empresa.nome} · {lido.rotulo}
        </p>
        <Filtros rota="/painel" lido={lido} vazio={!d.linhas.length} />
      </header>

      {d.saldoHoje === null ? (
        <Destaque rotulo="Resultado do período" centavos={resultado} tom={resultado < 0 ? "text-perigo" : ""}>
          {formatarBRL(resultado + r.resultado.previsto)} com o previsto. O saldo em caixa é da conta inteira: para ver, tire o filtro.
        </Destaque>
      ) : (
        <Destaque rotulo="Em caixa hoje" centavos={d.saldoHoje} tom={d.saldoHoje < 0 ? "text-perigo" : ""}>
          {d.semSaldoInicial.length ? "Só a soma do que foi lançado." : "Contas correntes e carteiras."}
        </Destaque>
      )}

      <section className="painel" aria-label="Fluxo de caixa">
        {temFluxo ? (
          <GraficoFluxo faixas={d.fluxo.faixas} hoje={hoje} />
        ) : (
          <>
            <h2 className="titulo-secao">Fluxo de caixa</h2>
            <p className="text-texto-2 mt-1 text-[15px]">Nada entrou, saiu ou está previsto neste período.</p>
          </>
        )}
      </section>

      <div>
        <Dobra
          titulo="Resultado"
          valor={formatarBRL(resultado, { sinal: resultado > 0 })}
          tom={resultado < 0 ? "text-perigo" : resultado > 0 ? "text-entrada" : ""}
        >
          <dl>
            <Total
              rotulo="Receitas"
              valor={r.receitas.realizado}
              detalhe={r.receitas.previsto ? `Mais ${formatarBRL(r.receitas.previsto)} previsto` : undefined}
            />
            <Total
              rotulo="Despesas"
              valor={r.despesas.realizado}
              detalhe={r.despesas.previsto ? `Mais ${formatarBRL(r.despesas.previsto)} previsto` : undefined}
            />
            <Total rotulo="Resultado com o previsto" valor={resultado + r.resultado.previsto} />
          </dl>
        </Dobra>
        <Dobra
          titulo="Contas a vencer"
          valor={atrasadas ? `${atrasadas} ${atrasadas === 1 ? "vencida" : "vencidas"}` : nVencem || "Nenhuma"}
          tom={atrasadas ? "text-perigo" : ""}
        >
          {nVencem === 0 && <p className="text-texto-2 text-[15px]">Nenhuma conta em aberto vence no período.</p>}
          <Vencimento titulo="A pagar, vencidas" c={r.pagarVencidas} href={relatorio("pagar")} alerta />
          <Vencimento titulo="A pagar, a vencer" c={r.pagarAVencer} href={relatorio("pagar")} />
          <Vencimento titulo="A receber, vencidas" c={r.receberVencidas} href={relatorio("receber")} alerta />
          <Vencimento titulo="A receber, a vencer" c={r.receberAVencer} href={relatorio("receber")} />
          {nAntes > 0 && (
            <p className="text-texto-2 pt-3 text-[14px]">
              Antes deste período ainda há {contas(nAntes)} sem pagamento: {formatarBRL(antes.pagar.total)} a pagar e {formatarBRL(antes.receber.total)} a
              receber.{" "}
              <Link href="/vencimentos?situacao=vencidas" className="text-marca underline">
                Ver vencidas
              </Link>
            </p>
          )}
        </Dobra>
        {folego && !d.semSaldoInicial.length && <Folegos cenarios={folego} />}
        {folego && d.semSaldoInicial.length > 0 && (
          <Dobra titulo="Fôlego do caixa" valor="Falta o saldo inicial">
            <p className="text-texto-2 text-[15px]">Para dizer até quando o dinheiro dura, falta saber quanto havia na conta quando você começou.</p>
            <Link
              href={d.semSaldoInicial.length === 1 ? `/contas/${d.semSaldoInicial[0]}` : "/contas"}
              className="text-marca nao-imprimir inline-flex min-h-11 items-center text-[15px] font-medium hover:underline"
            >
              Informar o saldo inicial
            </Link>
          </Dobra>
        )}
        <Despesas titulo="Despesas por categoria" grupos={agrupar(d.linhas, "categoria")} href={relatorio("categorias")} />
        {/* Quem não usa centro de custo veria uma linha só, "Sem centro de custo". */}
        {temCentros && <Despesas titulo="Despesas por centro de custo" grupos={porCentro} href={relatorio("centros")} />}
      </div>

      <Link href={relatorio("fluxo")} className="text-marca nao-imprimir inline-flex min-h-11 items-center text-[15px] font-medium hover:underline">
        Abrir os relatórios deste período
      </Link>
    </div>
  );
}

export default function PaginaPainel({ searchParams }: PageProps<"/painel">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
