import { io } from "next/cache";
import { TrilhoAbas } from "@/components/ui/TrilhoAbas";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileBarChart } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Filtros } from "@/components/gerencial/Filtros";
import { TabelaLancamentos } from "@/components/gerencial/TabelaLancamentos";
import { Destaque } from "@/components/ui/Destaque";
import { ComoFunciona } from "@/components/ui/Dobra";
import { BotaoImprimir } from "@/components/ui/BotaoImprimir";
import { exigirComDados, modoDoCartao } from "@/lib/dados";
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

/** O total que o relatório responde em destaque; os outros, numa linha embaixo. */
function Totais({ principal, itens }: { principal: [string, number]; itens: [string, number | null][] }) {
  return (
    <div className="pb-8">
      <Destaque rotulo={principal[0]} centavos={principal[1]} tom={principal[1] < 0 ? "text-perigo" : ""}>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {itens.map(
            ([r, v]) =>
              v !== null && (
                <li key={r}>
                  {r} <span className="valor text-texto">{formatarBRL(v)}</span>
                </li>
              ),
          )}
        </ul>
      </Destaque>
    </div>
  );
}

type Valores = { realizado: number; previsto: number };
interface LinhaTabela {
  nome: string;
  entrou: Valores;
  saiu: Valores;
  /** Fluxo de caixa: o saldo no fim do período. Sem ele, a última coluna é o resultado. */
  saldo?: number | null;
}
const comPrevisto = (v: Valores) => v.realizado + v.previsto;
/** Dinheiro da tabela: zero vira um traço, para os números de verdade saltarem. */
const dinheiro = (v: number) => (v ? formatarBRL(v) : <span className="text-texto-3">–</span>);

/** No computador, tabela com todas as colunas. No celular, uma linha por período ou grupo, sem rolar de lado. */
function Tabela({
  coluna,
  nomes,
  final,
  linhas,
  total,
}: {
  coluna: string;
  nomes: [string, string];
  final: string | null;
  linhas: LinhaTabela[];
  total: LinhaTabela;
}) {
  const ultimo = (l: LinhaTabela) => (l.saldo === undefined ? comPrevisto(l.entrou) - comPrevisto(l.saiu) : l.saldo);
  const [entrou, saiu] = nomes;
  return (
    <>
      <table className="hidden w-full text-[13.5px] md:table">
        <thead className="text-texto-2 text-left text-[12.5px]">
          <tr>
            {[coluna, entrou, `${entrou}, previsto`, saiu, `${saiu}, previsto`, ...(final ? [final] : [])].map((c, i) => (
              <th key={c} scope="col" className={`py-2.5 font-medium ${i ? "pl-5 text-right" : ""}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...linhas, total].map((l, i) => (
            <tr key={i} className={i === linhas.length ? "border-borda-forte border-t font-semibold" : "border-borda border-t"}>
              <th scope="row" className={`py-2.5 text-left ${i === linhas.length ? "" : "font-normal"}`}>
                {l.nome}
              </th>
              {[l.entrou.realizado, l.entrou.previsto, l.saiu.realizado, l.saiu.previsto, ...(final ? [ultimo(l) ?? 0] : [])].map((v, k) => (
                <td key={k} className={`valor py-2.5 pl-5 text-right whitespace-nowrap ${k === 4 ? "font-medium" : ""}`}>
                  {dinheiro(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="md:hidden">
        <p className="text-texto-3 flex justify-between gap-3 py-2 text-[12.5px]" aria-hidden>
          <span>{coluna}</span>
          <span>{final}</span>
        </p>
        <ul>
          {[...linhas, total].map((l, i) => {
            const previsto = [
              l.entrou.previsto ? `entra ${formatarBRL(l.entrou.previsto)}` : "",
              l.saiu.previsto ? `sai ${formatarBRL(l.saiu.previsto)}` : "",
            ].filter(Boolean);
            const feito = [
              l.entrou.realizado ? `${entrou} ${formatarBRL(l.entrou.realizado)}` : "",
              l.saiu.realizado ? `${saiu} ${formatarBRL(l.saiu.realizado)}` : "",
            ].filter(Boolean);
            // Um dia com um movimento só cabe numa linha: data, movimento e saldo.
            const curta = l.nome.length <= 8 && feito.length + previsto.length === 1 && feito.length === 1;
            return (
              <li key={i} className={`${curta ? "py-2.5" : "py-3"} ${i === linhas.length ? "border-borda-forte border-t" : "border-borda border-t"}`}>
                <p className={`flex items-baseline justify-between gap-4 text-[15px] ${i === linhas.length ? "font-semibold" : "font-medium"}`}>
                  <span className="min-w-0 break-words">
                    {l.nome}
                    {curta && <span className="text-texto-2 valor ml-3 text-[13px] font-normal">{feito[0]}</span>}
                  </span>
                  {final && <span className="valor shrink-0">{formatarBRL(ultimo(l) ?? 0)}</span>}
                </p>
                {!curta && feito.length > 0 && <p className="text-texto-2 valor mt-0.5 text-[13px]">{feito.join(" · ")}</p>}
                {previsto.length > 0 && <p className="text-texto-3 valor mt-0.5 text-[13px]">Previsto: {previsto.join(" · ")}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </>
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
          principal={
            fluxo.saldoFinal === null ? ["Entradas menos saídas", comPrevisto(e) - comPrevisto(s)] : ["Saldo no fim, com o previsto", fluxo.saldoFinal]
          }
          itens={[
            ["Começou com", fluxo.saldoInicial],
            ["Entradas", comPrevisto(e)],
            ["Saídas", comPrevisto(s)],
          ]}
        />
        <Tabela
          coluna="Período"
          nomes={["Entrou", "Saiu"]}
          final={saldo ? "Saldo" : null}
          linhas={comMovimento.map((f) => ({ nome: f.rotulo, entrou: f.entradas, saiu: f.saidas, saldo: f.saldo }))}
          total={{ nome: "Total", entrou: e, saiu: s, saldo: fluxo.saldoFinal }}
        />
        <ComoFunciona>
          É o dinheiro que passou pelas contas correntes e carteiras do filtro. Compra no cartão só aparece quando a fatura é paga, por isso o total pode ser
          diferente do de despesas. Conta vencida e não paga entra no dia de hoje.
        </ComoFunciona>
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
          principal={["Total", lista.reduce((x, t) => x + t.valorCentavos, 0)]}
          itens={[
            ["Vencidas", soma("vencida")],
            ["A vencer", soma("aberta")],
            [rel === "pagar" ? "Pagas" : "Recebidas", soma("paga")],
          ]}
        />
        <TabelaLancamentos key={rel} hoje={hoje} itens={lista.map((t) => ({ t, tipo: "", valor: t.valorCentavos }))} />
      </>
    );
  }
  const totais = (
    <Totais
      principal={["Resultado", r.resultado.realizado]}
      itens={[
        ["Receitas", r.receitas.realizado],
        ["Despesas", r.despesas.realizado],
        ["Com o previsto", comPrevisto(r.resultado)],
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
        coluna={GRUPOS[rel].coluna}
        nomes={["Receitas", "Despesas"]}
        final="Resultado"
        linhas={agrupar(d.linhas, GRUPOS[rel].por).map((g) => ({ nome: g.nome, entrou: g.receitas, saiu: g.despesas }))}
        total={{ nome: "Total", entrou: r.receitas, saiu: r.despesas }}
      />
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/relatorios">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só vale depois daqui: a partir deste ponto roda a cada visita
  const hoje = hojeISO();
  const rel = lerRelatorio(sp.rel);
  const lido = lerFiltroGerencial(sp, hoje);
  const { empresa, dados: d } = await exigirComDados((u) => carregarGerencial(u.supabase, lido.filtro, modoDoCartao(), hoje));
  const link = (base: string, r: string) => {
    const q = new URLSearchParams(lido.params);
    q.set("rel", r);
    return `${base}?${q}`;
  };
  return (
    <div className="mx-auto max-w-[1000px] space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Relatórios</h1>
          <p className="somente-impressao">
            {empresa.nome} · {lido.rotulo}
          </p>
        </div>
        <div className="nao-imprimir flex gap-2">
          <a href={link("/relatorios/csv", rel)} className="btn btn-fantasma btn-sm" download>
            <Download className="size-4" aria-hidden /> <span className="max-md:sr-only">Exportar CSV</span>
          </a>
          <BotaoImprimir />
        </div>
      </div>
      <TrilhoAbas rotulo="Relatório" atual={rel} className="nao-imprimir trilho -mx-4 flex gap-5 overflow-x-auto px-4 md:mx-0 md:px-0">
        {Object.entries(RELATORIOS).map(([id, rotulo]) => (
          <Link
            key={id}
            href={link("/relatorios", id)}
            scroll={false}
            aria-current={id === rel ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center text-[15px] font-medium underline-offset-8 ${id === rel ? "text-texto decoration-marca underline decoration-2" : "text-texto-2 hover:text-texto"}`}
          >
            {rotulo}
          </Link>
        ))}
      </TrilhoAbas>
      <Filtros rota="/relatorios" lido={lido} manter={{ rel }} vazio={!d.linhas.length} />
      <section aria-label={RELATORIOS[rel]} className="pt-6">
        <h2 className="sr-only print:not-sr-only">{RELATORIOS[rel]}</h2>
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
