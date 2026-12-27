import { io } from "next/cache";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileBarChart, ShieldAlert, ShieldCheck } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Filtros } from "@/components/gerencial/Filtros";
import { GraficoFluxo } from "@/components/graficos/GraficoFluxo";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { exigirComDados, modoDoCartao } from "@/lib/dados";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { agrupar, type Contas, type Folego, type LinhaGrupo, type Par } from "@/lib/financas/gerencial";
import { carregarFolego, carregarGerencial, DIAS_FOLEGO, lerFiltroGerencial } from "@/lib/gerencial-dados";

export const metadata: Metadata = { title: "Painel executivo" };

const contas = (n: number) => `${n} ${n === 1 ? "conta" : "contas"}`;
const previsto = (p: Par) => (p.previsto ? `Mais ${formatarBRL(p.previsto)} previsto` : "Nada mais previsto");

function Indicador({ rotulo, valor, detalhe, tom = "" }: { rotulo: string; valor: string; detalhe: string; tom?: string }) {
  return (
    <div className="painel min-w-0">
      {/* O número encolhe com o cartão: um saldo de milhões não pode vazar. */}
      <div className="@container">
        <p className="text-texto-2 text-[12.5px]">{rotulo}</p>
        <p className={`valor mt-1 text-[clamp(13px,10.5cqi,26px)] leading-tight font-medium ${tom}`}>{valor}</p>
        <p className="text-texto-3 mt-1 text-[12px]">{detalhe}</p>
      </div>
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

function Folegos({ cenarios, className = "" }: { cenarios: Folego[]; className?: string }) {
  const falta = cenarios.find((c) => c.negativoEm);
  // Sem nada a receber, atraso de cliente não muda o caixa: três linhas iguais viram uma.
  const semEfeito = cenarios.every((c) => c.menor === cenarios[0].menor && c.menorEm === cenarios[0].menorEm);
  const Icone = falta ? ShieldAlert : ShieldCheck;
  return (
    <section aria-label="Fôlego do caixa" className={`painel ${className}`}>
      <h2 className="titulo-secao flex items-center gap-2">
        <Icone className={`size-5 ${falta ? "text-alerta" : "text-entrada"}`} aria-hidden /> Fôlego do caixa
      </h2>
      <p className="text-texto-2 mt-0.5 text-[13px]">
        {cenarios[0].negativoEm
          ? `Com o que está previsto, falta dinheiro a partir de ${formatarData(cenarios[0].negativoEm)}.`
          : falta
            ? `O caixa aguenta os próximos ${DIAS_FOLEGO} dias, mas não se os clientes atrasarem ${falta.atraso} dias.`
            : `O caixa aguenta os próximos ${DIAS_FOLEGO} dias${semEfeito ? "" : ", mesmo se os clientes atrasarem 30 dias"}.`}
      </p>
      <dl className="divide-borda mt-2 divide-y">
        {(semEfeito ? cenarios.slice(0, 1) : cenarios).map((c) => (
          <div key={c.atraso} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <dt className="text-[14px] font-medium">
              {semEfeito ? "Menor saldo previsto" : c.atraso ? `Se atrasarem ${c.atraso} dias` : "Se todos pagarem em dia"}
            </dt>
            <dd className="text-right">
              <span className={`valor block text-[16px] font-semibold ${c.menor < 0 ? "text-perigo" : ""}`}>{formatarBRL(c.menor)}</span>
              <span className="text-texto-3 text-[12px]">
                {semEfeito ? "Em" : "Menor saldo, em"} {formatarData(c.menorEm)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-texto-3 mt-2 text-[12px]">Conta vencida e não paga entra como se fosse hoje. Só vale o que já está lançado.</p>
    </section>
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
    <section aria-label={titulo} className="painel">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="titulo-secao">{titulo}</h2>
        <Link href={href} className="text-marca -my-3 flex min-h-11 items-center text-[13px] font-medium">
          Ver tudo
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="text-texto-2 mt-3 text-[13.5px]">Nenhuma despesa no período.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {lista.map((g) => (
            <li key={g.id ?? "sem"}>
              <p className="flex items-baseline justify-between gap-3 text-[13.5px]">
                <span className="min-w-0 truncate">{g.nome}</span>
                <span className="valor shrink-0">{formatarBRL(total(g))}</span>
              </p>
              <span className="mt-1 flex h-1.5 gap-0.5" aria-hidden>
                <span className="h-full rounded-full bg-[var(--serie-gasto)]" style={parte(g.despesas.realizado)} />
                <span className="h-full rounded-full bg-[var(--serie-gasto)] opacity-40" style={parte(g.despesas.previsto)} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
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

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Painel executivo</h1>
          <p className="text-texto-2 text-[13px]">
            {empresa.nome} · {lido.rotulo}
          </p>
        </div>
        <div className="nao-imprimir flex gap-2">
          <Link href={relatorio("fluxo")} className="btn btn-secundario btn-sm">
            <FileBarChart className="size-4" aria-hidden /> Relatórios
          </Link>
          <BotaoImprimir />
        </div>
      </div>
      <Filtros rota="/painel" lido={lido} vazio={!d.linhas.length} />

      <section aria-label="Números do período" className="faixa grid grid-cols-2 xl:grid-cols-4">
        <Indicador
          rotulo="Saldo em caixa hoje"
          valor={d.saldoHoje === null ? "—" : formatarBRL(d.saldoHoje)}
          detalhe={
            d.saldoHoje === null
              ? "O saldo é da conta inteira. Tire o filtro de categoria, centro ou empreendimento"
              : d.semSaldoInicial.length
                ? "Só a soma do que foi lançado"
                : "Contas correntes e carteiras"
          }
        />
        <Indicador rotulo="Receitas" valor={formatarBRL(r.receitas.realizado)} detalhe={previsto(r.receitas)} />
        <Indicador rotulo="Despesas" valor={formatarBRL(r.despesas.realizado)} detalhe={previsto(r.despesas)} />
        <Indicador
          rotulo="Resultado"
          valor={formatarBRL(resultado)}
          detalhe={`${formatarBRL(resultado + r.resultado.previsto)} com o previsto`}
          tom={resultado < 0 ? "text-perigo" : resultado > 0 ? "text-entrada" : ""}
        />
      </section>

      <div className="grid gap-x-10 gap-y-9 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="painel min-w-0">
          {temFluxo ? (
            <GraficoFluxo faixas={d.fluxo.faixas} hoje={hoje} />
          ) : (
            <>
              <h2 className="titulo-secao">Fluxo de caixa</h2>
              <p className="text-texto-2 mt-1 text-[13.5px]">Nada entrou, saiu ou está previsto neste período.</p>
            </>
          )}
        </div>
        <section aria-label="Vencem no período" className="painel self-start">
          <h2 className="titulo-secao pb-2">Vencem no período</h2>
          {nVencem === 0 && <p className="text-texto-2 pb-3 text-[13.5px]">Nenhuma conta em aberto vence no período.</p>}
          <div className="divide-borda divide-y">
            <Vencimento titulo="A pagar, vencidas" c={r.pagarVencidas} href={relatorio("pagar")} alerta />
            <Vencimento titulo="A pagar, a vencer" c={r.pagarAVencer} href={relatorio("pagar")} />
            <Vencimento titulo="A receber, vencidas" c={r.receberVencidas} href={relatorio("receber")} alerta />
            <Vencimento titulo="A receber, a vencer" c={r.receberAVencer} href={relatorio("receber")} />
          </div>
          {nAntes > 0 && (
            <p className="border-borda text-texto-2 border-t py-3 text-[12.5px]">
              Antes deste período ainda há {contas(nAntes)} sem pagamento: {formatarBRL(antes.pagar.total)} a pagar e {formatarBRL(antes.receber.total)} a
              receber.{" "}
              <Link href="/vencimentos?situacao=vencidas" className="text-marca underline">
                Ver vencidas
              </Link>
            </p>
          )}
        </section>
      </div>

      <div className="grid items-start gap-x-10 gap-y-9 md:grid-cols-2">
        {folego && !d.semSaldoInicial.length && <Folegos cenarios={folego} className={temCentros ? "md:col-span-2" : ""} />}
        {folego && d.semSaldoInicial.length > 0 && (
          <section aria-label="Fôlego do caixa" className={`painel ${temCentros ? "md:col-span-2" : ""}`}>
            <h2 className="titulo-secao">Fôlego do caixa</h2>
            <p className="text-texto-2 mt-0.5 text-[13.5px]">Para dizer até quando o dinheiro dura, falta saber quanto havia na conta quando você começou.</p>
            <Link
              href={d.semSaldoInicial.length === 1 ? `/contas/${d.semSaldoInicial[0]}` : "/contas"}
              className="text-marca nao-imprimir inline-flex min-h-11 items-center text-[14px] font-medium hover:underline"
            >
              Informar o saldo inicial
            </Link>
          </section>
        )}
        <Despesas titulo="Despesas por categoria" grupos={agrupar(d.linhas, "categoria")} href={relatorio("categorias")} />
        {/* Quem não usa centro de custo veria uma linha só, "Sem centro de custo". */}
        {temCentros && <Despesas titulo="Despesas por centro de custo" grupos={porCentro} href={relatorio("centros")} />}
      </div>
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
