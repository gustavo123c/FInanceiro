import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileBarChart } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Filtros } from "@/components/gerencial/Filtros";
import { TabelaLancamentos } from "@/components/gerencial/TabelaLancamentos";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { exigirUsuario } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { agrupar, situacaoDe, type Situacao } from "@/lib/financas/gerencial";
import { carregarGerencial, lerFiltroGerencial, type DadosGerenciais } from "@/lib/gerencial-dados";
import { contasDoRelatorio, GRUPOS, lerRelatorio, NATUREZA, RELATORIOS, type Relatorio } from "@/lib/relatorios-csv";

export const metadata: Metadata = { title: "Relatórios" };

function Vazio() {
  return (
    <div className="vazio">
      <span className="vazio-icone">
        <FileBarChart className="size-5" aria-hidden />
      </span>
      <p className="font-medium">Nada neste período com esses filtros</p>
    </div>
  );
}

function Totais({ itens }: { itens: [string, number | null][] }) {
  return (
    <dl className="border-borda grid grid-cols-2 gap-x-4 gap-y-3 border-b px-4 py-3 md:grid-cols-4 md:px-5">
      {itens.map(
        ([r, v]) =>
          v !== null && (
            <div key={r} className="min-w-0">
              <dt className="text-texto-2 text-[12.5px]">{r}</dt>
              <dd className="valor text-[15px] font-semibold break-words">{formatarBRL(v)}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

type Celula = string | number | null;
/** Tabela larga: rola de lado dentro do cartão no celular. */
function Tabela({ colunas, linhas, total }: { colunas: string[]; linhas: Celula[][]; total: Celula[] }) {
  const linha = (l: Celula[], altura: string) =>
    l.map((v, j) => (
      <td key={j} className={`px-4 md:px-5 ${altura} ${j ? "valor text-right whitespace-nowrap" : ""}`}>
        {typeof v === "number" ? formatarBRL(v) : v}
      </td>
    ));
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela do relatório">
      <table className="w-full min-w-[680px] text-[13.5px]">
        <thead className="text-texto-2 text-left text-[12.5px]">
          <tr>
            {colunas.map((c, i) => (
              <th key={c} scope="col" className={`px-4 py-2.5 font-medium md:px-5 ${i ? "text-right" : ""}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i} className="border-borda border-t">
              {linha(l, "py-2")}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-borda-forte border-t font-semibold">{linha(total, "py-2.5")}</tr>
        </tfoot>
      </table>
    </div>
  );
}

function Corpo({ rel, d, hoje }: { rel: Relatorio; d: DadosGerenciais; hoje: string }) {
  const { resumo: r, fluxo } = d;
  if (rel === "fluxo") {
    const saldo = fluxo.saldoInicial !== null;
    const { entradas: e, saidas: s } = fluxo;
    const comMovimento = fluxo.faixas.filter(
      (f) => fluxo.faixas.length < 15 || f.entradas.realizado || f.entradas.previsto || f.saidas.realizado || f.saidas.previsto,
    );
    return (
      <>
        <Totais
          itens={[
            ["Saldo no início", fluxo.saldoInicial],
            ["Entradas", e.realizado + e.previsto],
            ["Saídas", s.realizado + s.previsto],
            ["Saldo no fim, com o previsto", fluxo.saldoFinal],
          ]}
        />
        <Tabela
          colunas={["Período", "Entradas realizadas", "Entradas previstas", "Saídas realizadas", "Saídas previstas", ...(saldo ? ["Saldo"] : [])]}
          linhas={comMovimento.map((f) => [
            f.rotulo,
            f.entradas.realizado,
            f.entradas.previsto,
            f.saidas.realizado,
            f.saidas.previsto,
            ...(saldo ? [f.saldo] : []),
          ])}
          total={["Total", e.realizado, e.previsto, s.realizado, s.previsto, ...(saldo ? [fluxo.saldoFinal] : [])]}
        />
        <p className="text-texto-3 border-borda border-t px-4 py-3 text-[12.5px] md:px-5">
          É o dinheiro que passou pelas contas correntes e carteiras do filtro. Compra no cartão só aparece quando a fatura é paga, por isso o total pode ser
          diferente do de despesas. Conta vencida e não paga entra no dia de hoje.
        </p>
      </>
    );
  }
  if (!d.linhas.length) return <Vazio />;
  if (rel === "pagar" || rel === "receber") {
    const lista = contasDoRelatorio(d.linhas, rel);
    if (!lista.length) return <Vazio />;
    const soma = (s: Situacao) => lista.filter((t) => situacaoDe(t, hoje) === s).reduce((x, t) => x + t.valorCentavos, 0);
    return (
      <>
        <Totais
          itens={[
            ["Vencidas", soma("vencida")],
            ["A vencer", soma("aberta")],
            [rel === "pagar" ? "Pagas" : "Recebidas", soma("paga")],
            ["Total", lista.reduce((x, t) => x + t.valorCentavos, 0)],
          ]}
        />
        <TabelaLancamentos key={rel} hoje={hoje} itens={lista.map((t) => ({ t, tipo: "", valor: t.valorCentavos }))} />
      </>
    );
  }
  const totais = (
    <Totais
      itens={[
        ["Receitas realizadas", r.receitas.realizado],
        ["Despesas realizadas", r.despesas.realizado],
        ["Resultado realizado", r.resultado.realizado],
        ["Resultado com o previsto", r.resultado.realizado + r.resultado.previsto],
      ]}
    />
  );
  if (rel === "lancamentos")
    return (
      <>
        {totais}
        <TabelaLancamentos
          hoje={hoje}
          itens={d.linhas.map((l) => ({ t: l.t, tipo: NATUREZA[l.natureza], valor: l.natureza === "receita" ? l.valor : -l.valor }))}
        />
      </>
    );
  return (
    <>
      {totais}
      <Tabela
        colunas={[GRUPOS[rel].coluna, "Receitas realizadas", "Receitas previstas", "Despesas realizadas", "Despesas previstas"]}
        linhas={agrupar(d.linhas, GRUPOS[rel].por).map((g) => [g.nome, g.receitas.realizado, g.receitas.previsto, g.despesas.realizado, g.despesas.previsto])}
        total={["Total", r.receitas.realizado, r.receitas.previsto, r.despesas.realizado, r.despesas.previsto]}
      />
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/relatorios">["searchParams"] }) {
  const { supabase, perfil, empresa } = await exigirUsuario();
  const hoje = hojeISO();
  const sp = await searchParams;
  const rel = lerRelatorio(sp.rel);
  const lido = lerFiltroGerencial(sp, hoje);
  const d = await carregarGerencial(supabase, lido.filtro, perfil.modo_cartao, hoje);
  const link = (base: string, r: string) => {
    const q = new URLSearchParams(lido.params);
    q.set("rel", r);
    return `${base}?${q}`;
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Relatórios</h1>
          <p className="text-texto-2 text-[13px]">
            {empresa.nome} · {lido.rotulo}
          </p>
        </div>
        <div className="nao-imprimir flex gap-2">
          <a href={link("/relatorios/csv", rel)} className="btn btn-secundario btn-sm" download>
            <Download className="size-4" aria-hidden /> Exportar CSV
          </a>
          <BotaoImprimir />
        </div>
      </div>
      <nav aria-label="Relatório" className="nao-imprimir trilho border-borda -mx-4 flex gap-5 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
        {Object.entries(RELATORIOS).map(([id, rotulo]) => (
          <Link
            key={id}
            href={link("/relatorios", id)}
            scroll={false}
            aria-current={id === rel ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-2 text-[14px] font-medium ${id === rel ? "border-marca text-texto" : "text-texto-2 hover:text-texto border-transparent"}`}
          >
            {rotulo}
          </Link>
        ))}
      </nav>
      <Filtros rota="/relatorios" lido={lido} manter={{ rel }} />
      <section aria-label={RELATORIOS[rel]} className="card overflow-hidden p-0">
        <h2 className="titulo-secao px-4 pt-4 pb-3 md:px-5">{RELATORIOS[rel]}</h2>
        <Corpo rel={rel} d={d} hoje={hoje} />
      </section>
    </div>
  );
}

export default function PaginaRelatorios({ searchParams }: PageProps<"/relatorios">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
