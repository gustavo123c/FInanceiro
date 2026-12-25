"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import Link from "next/link";
import { Building2, CheckCheck, CircleDot, Download, Inbox, Layers, Search, SearchX, SlidersHorizontal, Tag, Ban, UserRound, X } from "lucide-react";
import type { Agrupador, Prioridade, StatusLancamento } from "@/lib/tipos-app";
import { ORDEM_PRIORIDADE, ORDEM_STATUS, PRIORIDADE, STATUS, nomeAgrupador } from "@/lib/atividade";
import { NENHUM, type Recorte } from "@/lib/financas/recorte";
import { atualizarFluxo } from "@/app/acoes-equipe";
import { useMes } from "@/components/app/navegacao";
import type { TransacaoVista } from "@/lib/tipos-app";
import type { ModoCartao, TipoMovimento } from "@/lib/financas/tipos";
import { NINGUEM, SEM_CATEGORIA, filtrarLista, totaisDaLista, type Grupo, type Marcas } from "@/lib/financas/lista";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { alterarCategoriaEmMassa } from "@/app/acoes-lancamentos";
import { baixar, paraXLSX } from "@/lib/exportar";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { useApp } from "@/components/app/contexto";
import { FiltroOpcoes, FiltroValor, textoDoValor, type GrupoDeFiltro } from "./Filtro";
import { FolhaFiltros } from "./FolhaFiltros";
import { QuemDeve } from "./QuemDeve";
import { semQueda } from "@/lib/acao-cliente";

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

export type Fila = "revisao" | "meus" | "abertos" | "espera";
const FILAS: { id: Fila | null; rotulo: string; descricao: string }[] = [
  { id: null, rotulo: "Todos", descricao: "" },
  {
    id: "espera",
    rotulo: "Na espera",
    descricao: "Dinheiro sem data certa, como alguém que te deve. Fica fora dos totais até você marcar que recebeu ou pagou.",
  },
  { id: "revisao", rotulo: "Aguardando aprovação", descricao: "Pendentes e em revisão, de qualquer mês." },
  { id: "meus", rotulo: "Atribuídos a mim", descricao: "Tudo em aberto com você como responsável." },
  { id: "abertos", rotulo: "A pagar e receber", descricao: "Tudo que ainda não foi pago, por vencimento." },
];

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
  const { dados, toast, cancelar, podeEditar } = useApp();
  const { link } = useMes();
  const [toqueAba, setToqueAba] = useState(0);
  const { caixa: abas, indicador: sublinhado } = useIndicadorDeslizante(`${fila}-${toqueAba}`);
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
  const [filtrando, setFiltrando] = useState(false);
  const infoFila = FILAS.find((f) => f.id === fila) ?? FILAS[0];
  const linkFila = (f: Fila | null) => {
    const base = link("/transacoes");
    return f ? `${base}${base.includes("?") ? "&" : "?"}fila=${f}` : base;
  };
  const [q, setQ] = useState(inicial.q ?? "");
  const [vmin, setVmin] = useState<number | null>(null);
  const [vmax, setVmax] = useState<number | null>(null);
  const [limite, setLimite] = useState(PAGINA);
  const [sel, setSel] = useState(new Set<string>());
  const ultimoClique = useRef<string | null>(null);
  const busca = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inicial.focar) busca.current?.focus();
    const f = () => busca.current?.focus();
    window.addEventListener("focar-busca", f);
    return () => window.removeEventListener("focar-busca", f);
  }, [inicial.focar]);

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
  // Nas ações em massa não dá para escolher um arquivado.
  const ativos = (l: Agrupador[]) => new Set([NENHUM, ...l.filter((x) => !x.arquivado).map((x) => x.id)]);

  const filtradas = useMemo(() => filtrarLista(transacoes, { busca: q, marcas, minimo: vmin, maximo: vmax }), [transacoes, q, marcas, vmin, vmax]);
  const totais = useMemo(() => totaisDaLista(filtradas, modo), [filtradas, modo]);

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

  async function mudarFluxo(mudanca: Parameters<typeof atualizarFluxo>[1], mensagem: string) {
    const ids = [...sel];
    const r = await semQueda(() => atualizarFluxo(ids, mudanca));
    if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
    setSel(new Set());
    toast({ mensagem: `${mensagem} · ${r.alterados} ${r.alterados === 1 ? "lançamento" : "lançamentos"}` });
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

      <nav ref={abas} aria-label="Visões" className="border-borda trilho relative -mx-4 mb-3 flex gap-1 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
        <span
          ref={sublinhado}
          className="indicador-deslizante sublinhado-marca pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full opacity-0"
          aria-hidden
        />
        {FILAS.map((f) => {
          const ativa = f.id === fila;
          const n = f.id === "revisao" ? dados.contagens.revisao : f.id === "meus" ? dados.contagens.meus : f.id === "espera" ? dados.contagens.espera : 0;
          return (
            <Link
              key={f.rotulo}
              href={linkFila(f.id)}
              aria-current={ativa ? "page" : undefined}
              data-alvo-ativo={ativa}
              onClick={(e) => {
                // Desliza o sublinhado já no toque, sem esperar a lista chegar.
                abas.current?.querySelector('[data-alvo-ativo="true"]')?.setAttribute("data-alvo-ativo", "false");
                e.currentTarget.setAttribute("data-alvo-ativo", "true");
                setToqueAba((n) => n + 1);
              }}
              className={`-mb-px flex h-11 shrink-0 items-center gap-1.5 px-3 text-[14px] font-medium transition-colors md:h-9 md:px-2.5 md:text-[13px] ${
                ativa ? "text-texto" : "text-texto-2 hover:text-texto"
              }`}
            >
              {f.rotulo}
              {n > 0 && <span className="valor bg-superficie-3 text-texto-2 rounded px-1.5 text-[12px]">{n}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="bg-fundo/95 sticky top-16 z-20 -mx-4 space-y-3 px-4 pt-1 pb-2 backdrop-blur-md md:-mx-6 md:px-6 md:pb-3 lg:top-14">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="text-texto-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <input
              ref={busca}
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setLimite(PAGINA);
              }}
              placeholder="Nome ou valor"
              aria-label="Buscar por descrição, categoria, pessoa ou valor"
              className="campo h-11 pl-9 md:pr-12"
            />
            <kbd className="absolute top-1/2 right-3 hidden -translate-y-1/2 md:inline-grid">/</kbd>
          </div>
          <button type="button" className="btn btn-secundario h-11 shrink-0 md:hidden" aria-haspopup="dialog" onClick={() => setFiltrando(true)}>
            <SlidersHorizontal className="size-4" aria-hidden /> Filtrar
            {quantosFiltros > 0 && (
              <span className="valor bg-marca text-marca-texto grid h-5 min-w-5 place-items-center rounded-full px-1 text-[12px]">
                {quantosFiltros}
                <span className="sr-only">{quantosFiltros === 1 ? " filtro em uso" : " filtros em uso"}</span>
              </span>
            )}
          </button>
        </div>
        <div className="hidden flex-wrap gap-2 pb-0.5 md:flex">
          {grupos.map((g) => (
            <FiltroOpcoes key={g.id} rotulo={g.rotulo} opcoes={g.opcoes} marcados={g.marcados} onMudar={g.onMudar} />
          ))}
          <FiltroValor key={`${vmin}|${vmax}`} min={vmin} max={vmax} onMudar={mudarValor} />
        </div>
        {quantosFiltros > 0 && (
          <ul aria-label="Filtros em uso" className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 md:hidden">
            {grupos.flatMap((g) =>
              [...g.marcados].map((v) => (
                <li key={`${g.id}-${v}`}>
                  <FiltroEmUso
                    texto={g.opcoes.find((o) => o.valor === v)?.rotulo ?? v}
                    onTirar={() => g.onMudar(new Set([...g.marcados].filter((x) => x !== v)))}
                  />
                </li>
              )),
            )}
            {temValor && (
              <li>
                <FiltroEmUso texto={textoDoValor(vmin, vmax)} onTirar={() => mudarValor(null, null)} />
              </li>
            )}
          </ul>
        )}
      </div>
      <FolhaFiltros
        aberta={filtrando}
        onFechar={() => setFiltrando(false)}
        grupos={grupos}
        valor={{ min: vmin, max: vmax, onMudar: mudarValor }}
        quantos={filtradas.length}
        onLimpar={quantosFiltros > 0 ? limparFiltros : null}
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
        <div className="solta vazio">
          <span className="vazio-icone">
            {temFiltro ? (
              <SearchX className="size-5" aria-hidden />
            ) : fila ? (
              <CheckCheck className="size-5" aria-hidden />
            ) : (
              <Inbox className="size-5" aria-hidden />
            )}
          </span>
          <p className="font-medium">
            {temFiltro ? "Nenhum lançamento com esses filtros" : fila ? "Fila zerada" : `Nada lançado em ${rotuloMes.toLowerCase()}`}
          </p>
          <p className="text-texto-2 max-w-sm text-[13px]">
            {temFiltro
              ? "Tente outro termo ou limpe os filtros."
              : fila
                ? "Nenhum lançamento esperando por alguém aqui. Bom trabalho da equipe."
                : podeEditar
                  ? "Registre o primeiro lançamento ou importe uma planilha/extrato do banco."
                  : "Quando a equipe registrar lançamentos, eles aparecem aqui."}
          </p>
          {temFiltro ? (
            <button type="button" onClick={limpar} className="btn btn-secundario btn-sm mt-3">
              Limpar filtros
            </button>
          ) : (
            !fila &&
            podeEditar && (
              <Link href="/adicionar/planilha" className="btn btn-secundario btn-sm mt-3">
                Importar planilha ou OFX
              </Link>
            )
          )}
        </div>
      ) : (
        <ListaTransacoes transacoes={visiveis} hoje={hoje} modo={modo} selecionadas={sel} alternar={alternar} deslizar />
      )}

      {filtradas.length > limite && (
        <button type="button" className="btn btn-secundario mt-4 w-full" onClick={() => setLimite(limite + PAGINA)}>
          Mostrar mais ({filtradas.length - limite} restantes)
        </button>
      )}

      {sel.size > 0 && (
        <div className="anim-baixo fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6">
          <div
            role="toolbar"
            aria-label="Ações em massa"
            className="bg-superficie flex w-full max-w-5xl items-center gap-0.5 overflow-x-auto rounded-xl p-1.5 pl-3 shadow-[var(--sombra-flutuante)]"
          >
            <span className="tabular flex-1 pr-2 text-[14px] font-medium whitespace-nowrap">
              {sel.size} {sel.size === 1 ? "selecionada" : "selecionadas"}
            </span>
            {podeEditar && (
              <>
                <SeletorMassa
                  rotulo="Status"
                  Icone={CircleDot}
                  opcoes={opcoesStatus}
                  onEscolher={(v) => mudarFluxo({ status: v as StatusLancamento }, `Status: ${STATUS[v as StatusLancamento].rotulo}`)}
                />
                <SeletorMassa
                  rotulo="Conferido"
                  Icone={CheckCheck}
                  opcoes={[
                    { valor: "sim", rotulo: "Marcar como conferido" },
                    { valor: "nao", rotulo: "Tirar a marca" },
                  ]}
                  onEscolher={(v) => mudarFluxo({ conferido: v === "sim" }, v === "sim" ? "Conferido" : "Marca de conferido retirada")}
                />
                <SeletorMassa
                  rotulo="Responsável"
                  Icone={UserRound}
                  opcoes={opcoesResponsavel}
                  onEscolher={(v) =>
                    mudarFluxo(
                      { responsavelId: v === NINGUEM ? null : v },
                      v === NINGUEM ? "Responsável removido" : `Atribuído a ${dados.equipe.find((m) => m.id === v)?.nome}`,
                    )
                  }
                />
                <SeletorMassa
                  rotulo="Prioridade"
                  Icone={Tag}
                  opcoes={opcoesPrioridade}
                  esconderNoCelular
                  onEscolher={(v) => mudarFluxo({ prioridade: v as Prioridade }, `Prioridade: ${PRIORIDADE[v as Prioridade].rotulo}`)}
                />
                {opcoesEmpreendimento.length > 0 && (
                  <SeletorMassa
                    rotulo="Empreendimento"
                    Icone={Building2}
                    opcoes={opcoesEmpreendimento.filter((o) => ativos(dados.empreendimentos).has(o.valor))}
                    onEscolher={(v) =>
                      mudarFluxo(
                        { empreendimentoId: v === NENHUM ? null : v },
                        v === NENHUM ? "Empreendimento removido" : (dados.empreendimentos.find((x) => x.id === v)?.nome ?? "Empreendimento"),
                      )
                    }
                  />
                )}
                {opcoesCentro.length > 0 && (
                  <SeletorMassa
                    rotulo="Centro de custo"
                    Icone={Layers}
                    opcoes={opcoesCentro.filter((o) => ativos(dados.centrosCusto).has(o.valor))}
                    onEscolher={(v) =>
                      mudarFluxo(
                        { centroCustoId: v === NENHUM ? null : v },
                        v === NENHUM ? "Centro de custo removido" : (dados.centrosCusto.find((x) => x.id === v)?.nome ?? "Centro de custo"),
                      )
                    }
                  />
                )}
              </>
            )}
            {podeEditar && (
              <label className="relative hidden md:block">
                <span className="btn btn-fantasma btn-sm pointer-events-none">
                  <Tag className="size-4" aria-hidden /> Categoria
                </span>
                <select
                  aria-label="Mudar categoria das selecionadas"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value=""
                  onChange={async (e) => {
                    const cat = dados.categorias.find((c) => c.id === e.target.value);
                    if (!cat) return;
                    const ids = [...sel];
                    const antes = selecionadas.filter((t) => t.tipo === "saida").map((t) => ({ id: t.id, categoriaId: t.categoriaId }));
                    const r = await semQueda(() => alterarCategoriaEmMassa(ids, cat.id));
                    const mudadas = "alteradas" in r ? r.alteradas : 0;
                    if (!mudadas) return toast({ mensagem: "Nada mudou. Só gastos mudam por aqui: confira a seleção e tente de novo.", tipo: "erro" });
                    setSel(new Set());
                    toast({
                      mensagem: `${mudadas} movida${mudadas === 1 ? "" : "s"} para ${cat.nome}${r.ok ? "" : ". As outras não mudaram: tente de novo"}`,
                      ...(!r.ok && { tipo: "erro" as const }),
                      acao: {
                        rotulo: "Desfazer",
                        executar: async () => {
                          const porCat = new Map<string, string[]>();
                          antes.forEach((a) => a.categoriaId && porCat.set(a.categoriaId, [...(porCat.get(a.categoriaId) ?? []), a.id]));
                          let falhou = false;
                          for (const [c, lista] of porCat) falhou = !(await semQueda(() => alterarCategoriaEmMassa(lista, c))).ok || falhou;
                          if (falhou) toast({ mensagem: "Nem tudo voltou à categoria de antes. Confira a lista.", tipo: "erro" });
                        },
                      },
                    });
                  }}
                >
                  <option value="" disabled>
                    Mover para…
                  </option>
                  {dados.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="btn btn-fantasma btn-sm"
              onClick={async () => baixar(`lancamentos-selecionados.xlsx`, await paraXLSX(selecionadas))}
            >
              <Download className="size-4" aria-hidden /> <span className="hidden sm:inline">Exportar</span>
            </button>
            {podeEditar && (
              <button
                type="button"
                className="btn btn-fantasma btn-sm text-perigo"
                onClick={async () => {
                  const ids = [...sel];
                  setSel(new Set());
                  await cancelar(ids);
                }}
              >
                <Ban className="size-4" aria-hidden /> <span className="hidden sm:inline">Cancelar</span>
              </button>
            )}
            <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label="Limpar seleção" onClick={() => setSel(new Set())}>
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Um filtro em uso, no celular: tocar tira. */
function FiltroEmUso({ texto, onTirar }: { texto: string; onTirar: () => void }) {
  return (
    <button type="button" className="chip whitespace-nowrap" data-ativo aria-label={`Tirar o filtro ${texto}`} onClick={onTirar}>
      <span className="max-w-44 truncate">{texto}</span>
      <X className="size-3.5" aria-hidden />
    </button>
  );
}

/** Botão da barra de ações em massa que abre um seletor nativo (acessível e bom no celular). */
function SeletorMassa({
  rotulo,
  Icone,
  opcoes,
  onEscolher,
  esconderNoCelular,
}: {
  rotulo: string;
  Icone: typeof Tag;
  opcoes: { valor: string; rotulo: string }[];
  onEscolher: (valor: string) => void;
  esconderNoCelular?: boolean;
}) {
  return (
    <label title={rotulo} className={`relative shrink-0 ${esconderNoCelular ? "hidden md:block" : ""}`}>
      <span className="btn btn-fantasma btn-sm pointer-events-none">
        <Icone className="size-4" aria-hidden /> <span className="hidden lg:inline">{rotulo}</span>
      </span>
      <select
        aria-label={`Mudar ${rotulo.toLowerCase()} das selecionadas`}
        className="absolute inset-0 cursor-pointer opacity-0"
        value=""
        onChange={(e) => e.target.value && onEscolher(e.target.value)}
      >
        <option value="" disabled>
          {rotulo}…
        </option>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}
