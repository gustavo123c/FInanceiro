"use client";

import { useMemo, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import type { Agrupador } from "@/lib/tipos-app";
import { ORDEM_PRIORIDADE, ORDEM_STATUS, PRIORIDADE, STATUS, nomeAgrupador } from "@/lib/atividade";
import { NENHUM, type Recorte } from "@/lib/financas/recorte";
import type { TransacaoVista } from "@/lib/tipos-app";
import type { ModoCartao, TipoMovimento } from "@/lib/financas/tipos";
import { NINGUEM, SEM_CATEGORIA, filtrarLista, totaisDaLista, type Grupo, type Marcas } from "@/lib/financas/lista";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { baixar, paraXLSX } from "@/lib/exportar";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { useApp } from "@/components/app/contexto";
import { AbasFilas, FILAS, type Fila } from "./AbasFilas";
import { AcoesEmMassa } from "./AcoesEmMassa";
import { BarraDeFiltros } from "./BarraDeFiltros";
import type { GrupoDeFiltro } from "./Filtro";
import { ListaVazia } from "./ListaVazia";
import { QuemDeve } from "./QuemDeve";

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "Gastos" },
  { valor: "entrada", rotulo: "Entradas" },
  { valor: "investimento", rotulo: "Investimentos" },
  { valor: "transferencia", rotulo: "Transferências" },
];
const CONFERIDO = [
  { valor: "sim", rotulo: "Conferidos" },
  { valor: "nao", rotulo: "Falta conferir" },
];
const PAGINA = 200;

export function TelaTransacoes({
  transacoes,
  hoje,
  modo,
  rotuloMes,
  mes,
  inicial,
  fila = null,
}: {
  fila?: Fila | null;
  transacoes: TransacaoVista[];
  hoje: string;
  modo: ModoCartao;
  rotuloMes: string;
  mes: string;
  inicial: { q?: string; categoria?: string; pessoa?: string; focar?: boolean; recorte: Recorte };
}) {
  const { dados } = useApp();
  const [marcas, setMarcas] = useState<Marcas>(() => {
    const um = (v: string | null | undefined) => (v ? new Set([v]) : undefined);
    return {
      categoria: um(inicial.categoria),
      pessoa: um(inicial.pessoa),
      conta: um(inicial.recorte.conta),
      empreendimento: um(inicial.recorte.empreendimento),
      centro: um(inicial.recorte.centro),
    };
  });
  const infoFila = FILAS.find((f) => f.id === fila) ?? FILAS[0];
  const [q, setQ] = useState(inicial.q ?? "");
  const [vmin, setVmin] = useState<number | null>(null);
  const [vmax, setVmax] = useState<number | null>(null);
  const [limite, setLimite] = useState(PAGINA);
  const [sel, setSel] = useState(new Set<string>());
  const ultimoClique = useRef<string | null>(null);

  // Seleção some quando os itens deixam de existir (ex.: excluídos).
  // Ajustado durante a renderização (sem efeito), para não renderizar duas vezes.
  const [listaAnterior, setListaAnterior] = useState(transacoes);
  if (listaAnterior !== transacoes) {
    setListaAnterior(transacoes);
    const ids = new Set(transacoes.map((t) => t.id));
    const n = new Set([...sel].filter((id) => ids.has(id)));
    if (n.size !== sel.size) setSel(n);
  }

  const opcoesCat = useMemo(() => {
    const m = new Map<string, string>();
    transacoes.forEach((t) => t.tipo === "saida" && m.set(t.categoria ?? SEM_CATEGORIA, t.categoriaCor ?? "var(--texto-3)"));
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")).map(([valor, cor]) => ({ valor, rotulo: valor, cor }));
  }, [transacoes]);
  const opcoesPessoa = useMemo(
    () =>
      [...new Set(transacoes.map((t) => t.pessoa).filter(Boolean) as string[])]
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((p) => ({ valor: p, rotulo: p })),
    [transacoes],
  );
  const opcoesStatus = ORDEM_STATUS.map((v) => ({ valor: v, rotulo: STATUS[v].rotulo }));
  const opcoesPrioridade = ORDEM_PRIORIDADE.map((v) => ({ valor: v, rotulo: PRIORIDADE[v].rotulo }));
  const opcoesResponsavel = [
    ...dados.equipe.map((m) => ({ valor: m.id, rotulo: m.eu ? `${m.nome} (você)` : m.nome })),
    { valor: NINGUEM, rotulo: "Sem responsável" },
  ];
  const opcoesConta = useMemo(() => dados.contas.map((c) => ({ valor: c.id, rotulo: c.nome })), [dados.contas]);

  const opcoesAgrupador = (l: Agrupador[], vazio: string) =>
    l.length ? [...l.map((x) => ({ valor: x.id, rotulo: nomeAgrupador(x) })), { valor: NENHUM, rotulo: vazio }] : [];
  const opcoesEmpreendimento = opcoesAgrupador(dados.empreendimentos, "Sem empreendimento");
  const opcoesCentro = opcoesAgrupador(dados.centrosCusto, "Sem centro de custo");
  const filtradas = useMemo(() => filtrarLista(transacoes, { busca: q, marcas, minimo: vmin, maximo: vmax }), [transacoes, q, marcas, vmin, vmax]);
  // No mês, o que ainda não aconteceu fica fora da soma, como na Visão geral. Nas filas, ou se só há isso, a soma é do que está em aberto.
  const soComData = !fila && filtradas.some((t) => t.data);
  const totais = useMemo(() => totaisDaLista(soComData ? filtradas.filter((t) => t.data) : filtradas, modo), [filtradas, modo, soComData]);

  // Na ordem em que se procura um lançamento. Grupo sem escolha a fazer não aparece.
  const todosOsGrupos: Omit<GrupoDeFiltro, "marcados" | "onMudar">[] = [
    { id: "tipo", rotulo: "Tipo", opcoes: TIPOS },
    { id: "categoria", rotulo: "Categoria", opcoes: opcoesCat },
    { id: "pessoa", rotulo: "Pessoa", opcoes: opcoesPessoa },
    { id: "conta", rotulo: "Conta", opcoes: opcoesConta.length > 1 ? opcoesConta : [] },
    { id: "status", rotulo: "Status", opcoes: opcoesStatus },
    { id: "conferido", rotulo: "Conferido", opcoes: CONFERIDO },
    { id: "prioridade", rotulo: "Prioridade", opcoes: opcoesPrioridade },
    { id: "responsavel", rotulo: "Responsável", opcoes: dados.equipe.length > 1 ? opcoesResponsavel : [] },
    { id: "empreendimento", rotulo: "Empreendimento", opcoes: opcoesEmpreendimento },
    { id: "centro", rotulo: "Centro de custo", opcoes: opcoesCentro },
  ];
  const mudarMarcas = (g: Grupo, m: ReadonlySet<string>) => setMarcas((antes) => ({ ...antes, [g]: m }));
  const grupos: GrupoDeFiltro[] = todosOsGrupos
    .filter((g) => g.opcoes.length > 0 || marcas[g.id]?.size)
    .map((g) => ({ ...g, marcados: marcas[g.id] ?? new Set<string>(), onMudar: (m) => mudarMarcas(g.id, m) }));
  const temValor = vmin !== null || vmax !== null;
  const quantosFiltros = grupos.reduce((n, g) => n + g.marcados.size, 0) + (temValor ? 1 : 0);
  const temFiltro = !!q.trim() || quantosFiltros > 0;
  const mudarValor = (a: number | null, b: number | null) => {
    setVmin(a);
    setVmax(b);
  };
  function limparFiltros() {
    setMarcas({});
    mudarValor(null, null);
  }
  function limpar() {
    setQ("");
    limparFiltros();
  }

  function alternar(id: string, intervalo: boolean) {
    setSel((s) => {
      const n = new Set(s);
      if (intervalo && ultimoClique.current) {
        const ids = filtradas.map((t) => t.id);
        const [a, b] = [ids.indexOf(ultimoClique.current), ids.indexOf(id)].sort((x, y) => x - y);
        if (a >= 0) ids.slice(a, b + 1).forEach((x) => n.add(x));
      } else if (n.has(id)) n.delete(id);
      else n.add(id);
      ultimoClique.current = id;
      return n;
    });
  }

  const visiveis = filtradas.slice(0, limite);
  const selecionadas = filtradas.filter((t) => sel.has(t.id));
  const todasMarcadas = visiveis.length > 0 && visiveis.every((t) => sel.has(t.id));

  return (
    // Com filtros em uso, a barra do celular cresce uma linha, e os dias da lista param mais embaixo.
    <div className={`mx-auto max-w-[1040px] ${quantosFiltros > 0 ? "max-md:[--topo-lista:11.75rem]" : ""}`}>
      <div className="mb-2 flex items-end justify-between gap-3 md:mb-4">
        <div>
          <h1 className="titulo-pagina">{fila ? infoFila.rotulo : "Lançamentos"}</h1>
          <p className="text-texto-2 text-[13px]">{fila ? infoFila.descricao : rotuloMes}</p>
        </div>
        <button
          type="button"
          className="btn btn-secundario max-md:btn-icone md:btn-sm shrink-0 max-md:size-11"
          onClick={async () => baixar(`lancamentos-${fila ?? mes}.xlsx`, await paraXLSX(filtradas))}
          disabled={!filtradas.length}
          title="Baixa os lançamentos desta tela, com os filtros aplicados, para abrir no Excel"
        >
          <Download className="size-4" aria-hidden /> <span className="max-md:sr-only">Baixar planilha</span>
        </button>
      </div>

      <AbasFilas fila={fila} />

      <BarraDeFiltros
        q={q}
        onBusca={(v) => {
          setQ(v);
          setLimite(PAGINA);
        }}
        focar={inicial.focar}
        grupos={grupos}
        valor={{ min: vmin, max: vmax, onMudar: mudarValor }}
        emUso={quantosFiltros}
        quantos={filtradas.length}
        onLimpar={limparFiltros}
      />

      <h2 className="sr-only">Lista de lançamentos</h2>
      <div className="text-texto-2 mb-2 flex items-center gap-x-4 gap-y-1 text-[13px] md:mb-3 md:flex-wrap md:px-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className={`size-5 accent-[var(--marca)] md:size-4 ${sel.size ? "" : "max-md:hidden"}`}
            checked={todasMarcadas}
            onChange={() => setSel(todasMarcadas ? new Set() : new Set(visiveis.map((t) => t.id)))}
            aria-label="Selecionar todas"
          />
          <span className="tabular whitespace-nowrap" aria-live="polite">
            {filtradas.length} {filtradas.length === 1 ? "lançamento" : "lançamentos"}
          </span>
        </label>
        <span className={`valor whitespace-nowrap max-md:ml-auto ${totais.entradas ? "" : "max-md:hidden"}`}>
          <span className="max-md:sr-only">Entradas </span>
          <span className="text-entrada">{formatarBRL(totais.entradas, { sinal: true })}</span>
        </span>
        <span className={`valor whitespace-nowrap ${totais.entradas ? "" : "max-md:ml-auto"} ${totais.gastos ? "" : "max-md:hidden"}`}>
          <span className="max-md:sr-only">Gastos </span>
          <span className="text-texto">{formatarBRL(-totais.gastos)}</span>
        </span>
        {temFiltro && (
          <button type="button" onClick={limpar} className="text-texto-2 hover:text-texto ml-auto hidden items-center gap-1 md:flex">
            <X className="size-3.5" aria-hidden /> Limpar filtros
          </button>
        )}
      </div>

      {fila === "espera" && <QuemDeve itens={filtradas} />}

      {filtradas.length === 0 ? (
        <ListaVazia motivo={temFiltro ? "filtro" : fila ? "fila" : "mes"} rotuloMes={rotuloMes} aoLimpar={limpar} />
      ) : (
        <ListaTransacoes transacoes={visiveis} hoje={hoje} modo={modo} selecionadas={sel} alternar={alternar} deslizar abertasForaDaSoma={soComData} />
      )}

      {filtradas.length > limite && (
        <button type="button" className="btn btn-secundario mt-4 w-full" onClick={() => setLimite(limite + PAGINA)}>
          Mostrar mais ({filtradas.length - limite} restantes)
        </button>
      )}

      {sel.size > 0 && (
        <AcoesEmMassa
          ids={sel}
          selecionadas={selecionadas}
          opcoes={{
            status: opcoesStatus,
            prioridade: opcoesPrioridade,
            responsavel: opcoesResponsavel,
            empreendimento: opcoesEmpreendimento,
            centro: opcoesCentro,
          }}
          onLimpar={() => setSel(new Set())}
        />
      )}
    </div>
  );
}
