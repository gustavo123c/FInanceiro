"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import Link from "next/link";
import { Building2, CheckCheck, CircleDot, Download, Inbox, Layers, Search, SearchX, Tag, Ban, UserRound, X } from "lucide-react";
import type { Agrupador, Prioridade, StatusLancamento } from "@/lib/tipos-app";
import { ORDEM_PRIORIDADE, ORDEM_STATUS, PRIORIDADE, STATUS, nomeAgrupador } from "@/lib/atividade";
import { NENHUM, type Recorte } from "@/lib/financas/recorte";
import { atualizarFluxo } from "@/app/acoes-equipe";
import { useMes } from "@/components/app/navegacao";
import type { TransacaoVista } from "@/lib/tipos-app";
import { FORMAS_PAGAMENTO, type ModoCartao, type TipoMovimento } from "@/lib/financas/tipos";
import { contaComoSaida } from "@/lib/financas/calculos";
import { normalizar } from "@/lib/financas/texto";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { alterarCategoriaEmMassa } from "@/app/acoes-lancamentos";
import { baixar, paraXLSX } from "@/lib/exportar";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { useApp } from "@/components/app/contexto";
import { FiltroOpcoes, FiltroValor } from "./Filtro";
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
  const [status, setStatus] = useState(new Set<string>());
  const [responsaveis, setResponsaveis] = useState(new Set<string>());
  const [prioridades, setPrioridades] = useState(new Set<string>());
  const [conferidos, setConferidos] = useState(new Set<string>());
  const infoFila = FILAS.find((f) => f.id === fila) ?? FILAS[0];
  const linkFila = (f: Fila | null) => {
    const base = link("/transacoes");
    return f ? `${base}${base.includes("?") ? "&" : "?"}fila=${f}` : base;
  };
  const [q, setQ] = useState(inicial.q ?? "");
  const [tipos, setTipos] = useState(new Set<TipoMovimento>());
  const [cats, setCats] = useState(new Set<string>(inicial.categoria ? [inicial.categoria] : []));
  const [pessoas, setPessoas] = useState(new Set<string>(inicial.pessoa ? [inicial.pessoa] : []));
  const conjunto = (v: string | null) => new Set<string>(v ? [v] : []);
  const [contas, setContas] = useState(() => conjunto(inicial.recorte.conta));
  const [empreendimentos, setEmpreendimentos] = useState(() => conjunto(inicial.recorte.empreendimento));
  const [centros, setCentros] = useState(() => conjunto(inicial.recorte.centro));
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
    transacoes.forEach((t) => t.tipo === "saida" && m.set(t.categoria ?? "Sem categoria", t.categoriaCor ?? "var(--texto-3)"));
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
    { valor: "ninguem", rotulo: "Sem responsável" },
  ];
  const opcoesConta = useMemo(() => dados.contas.map((c) => ({ valor: c.id, rotulo: c.nome })), [dados.contas]);

  const opcoesAgrupador = (l: Agrupador[], vazio: string) =>
    l.length ? [...l.map((x) => ({ valor: x.id, rotulo: nomeAgrupador(x) })), { valor: NENHUM, rotulo: vazio }] : [];
  const opcoesEmpreendimento = opcoesAgrupador(dados.empreendimentos, "Sem empreendimento");
  const opcoesCentro = opcoesAgrupador(dados.centrosCusto, "Sem centro de custo");
  // Nas ações em massa não dá para escolher um arquivado.
  const ativos = (l: Agrupador[]) => new Set([NENHUM, ...l.filter((x) => !x.arquivado).map((x) => x.id)]);

  const termo = normalizar(q);
  const filtradas = useMemo(
    () =>
      transacoes.filter((t) => {
        if (termo) {
          const alvo = normalizar(
            `${t.descricao} ${t.categoria ?? ""} ${t.pessoa ?? ""} ${t.empreendimento ?? ""} ${t.centroCusto ?? ""} ${t.observacao ?? ""} ${t.formaPagamento ? FORMAS_PAGAMENTO[t.formaPagamento] : ""} ${(t.valorCentavos / 100).toFixed(2).replace(".", ",")}`,
          );
          if (!termo.split(" ").every((p) => alvo.includes(p))) return false;
        }
        if (tipos.size && !tipos.has(t.tipo)) return false;
        if (cats.size && (t.tipo !== "saida" || !cats.has(t.categoria ?? "Sem categoria"))) return false;
        if (pessoas.size && (!t.pessoa || !pessoas.has(t.pessoa))) return false;
        if (contas.size && (!t.contaId || !contas.has(t.contaId))) return false;
        if (empreendimentos.size && !empreendimentos.has(t.empreendimentoId ?? NENHUM)) return false;
        if (centros.size && !centros.has(t.centroCustoId ?? NENHUM)) return false;
        if (vmin !== null && t.valorCentavos < vmin) return false;
        if (vmax !== null && t.valorCentavos > vmax) return false;
        // Cancelado só aparece quando a pessoa pede pelo filtro de status.
        if (status.size ? !status.has(t.status) : t.status === "cancelado") return false;
        if (conferidos.size && !conferidos.has(t.conferido ? "sim" : "nao")) return false;
        if (prioridades.size && !prioridades.has(t.prioridade)) return false;
        if (responsaveis.size && !responsaveis.has(t.responsavelId ?? "ninguem")) return false;
        return true;
      }),
    [transacoes, termo, tipos, cats, pessoas, contas, empreendimentos, centros, vmin, vmax, status, conferidos, prioridades, responsaveis],
  );

  const totais = useMemo(() => {
    let entradas = 0;
    let gastos = 0;
    for (const t of filtradas) {
      if (t.status === "cancelado") continue;
      if (t.tipo === "entrada") entradas += t.valorCentavos;
      else if (t.tipo === "saida" && contaComoSaida(t, modo)) gastos += t.valorCentavos;
    }
    return { entradas, gastos };
  }, [filtradas, modo]);

  const temFiltro =
    !!termo ||
    tipos.size +
      cats.size +
      pessoas.size +
      contas.size +
      empreendimentos.size +
      centros.size +
      status.size +
      conferidos.size +
      prioridades.size +
      responsaveis.size >
      0 ||
    vmin !== null ||
    vmax !== null;
  function limpar() {
    setStatus(new Set());
    setConferidos(new Set());
    setPrioridades(new Set());
    setResponsaveis(new Set());
    setQ("");
    setTipos(new Set());
    setCats(new Set());
    setPessoas(new Set());
    setContas(new Set());
    setEmpreendimentos(new Set());
    setCentros(new Set());
    setVmin(null);
    setVmax(null);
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
    <div className="mx-auto max-w-[1040px]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">{fila ? infoFila.rotulo : "Lançamentos"}</h1>
          <p className="text-texto-2 text-[13px]">{fila ? infoFila.descricao : rotuloMes}</p>
        </div>
        <button
          type="button"
          className="btn btn-secundario btn-sm"
          onClick={async () => baixar(`lancamentos-${fila ?? mes}.xlsx`, await paraXLSX(filtradas))}
          disabled={!filtradas.length}
          title="Baixa os lançamentos desta tela, com os filtros aplicados, para abrir no Excel"
        >
          <Download className="size-4" aria-hidden /> Baixar planilha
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

      <div className="bg-fundo/95 sticky top-16 z-20 -mx-4 space-y-3 px-4 pt-1 pb-3 backdrop-blur-md md:-mx-6 md:px-6 lg:top-14">
        <div className="relative">
          <Search className="text-texto-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <input
            ref={busca}
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimite(PAGINA);
            }}
            placeholder="Buscar por descrição, categoria, pessoa ou valor"
            aria-label="Buscar transações"
            className="campo h-11 pr-12 pl-9"
          />
          <kbd className="absolute top-1/2 right-3 hidden -translate-y-1/2 md:inline-grid">/</kbd>
        </div>
        <div className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          <FiltroOpcoes rotulo="Status" opcoes={opcoesStatus} marcados={status} onMudar={setStatus} />
          <FiltroOpcoes rotulo="Conferido" opcoes={CONFERIDO} marcados={conferidos} onMudar={setConferidos} />
          {opcoesEmpreendimento.length > 0 && (
            <FiltroOpcoes rotulo="Empreendimento" opcoes={opcoesEmpreendimento} marcados={empreendimentos} onMudar={setEmpreendimentos} />
          )}
          {opcoesCentro.length > 0 && <FiltroOpcoes rotulo="Centro de custo" opcoes={opcoesCentro} marcados={centros} onMudar={setCentros} />}
          {dados.equipe.length > 1 && <FiltroOpcoes rotulo="Responsável" opcoes={opcoesResponsavel} marcados={responsaveis} onMudar={setResponsaveis} />}
          <FiltroOpcoes rotulo="Prioridade" opcoes={opcoesPrioridade} marcados={prioridades} onMudar={setPrioridades} />
          <FiltroOpcoes rotulo="Tipo" opcoes={TIPOS} marcados={tipos} onMudar={setTipos} />
          <FiltroOpcoes rotulo="Categoria" opcoes={opcoesCat} marcados={cats} onMudar={setCats} />
          <FiltroOpcoes rotulo="Pessoa" opcoes={opcoesPessoa} marcados={pessoas} onMudar={setPessoas} />
          {opcoesConta.length > 1 && <FiltroOpcoes rotulo="Conta" opcoes={opcoesConta} marcados={contas} onMudar={setContas} />}
          <FiltroValor
            min={vmin}
            max={vmax}
            onMudar={(a, b) => {
              setVmin(a);
              setVmax(b);
            }}
          />
        </div>
      </div>

      <div className="text-texto-2 mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-2 text-[13px] md:px-3">
        <label className="flex min-h-11 items-center gap-2 md:min-h-0">
          <input
            type="checkbox"
            className="size-5 accent-[var(--marca)] md:size-4"
            checked={todasMarcadas}
            onChange={() => setSel(todasMarcadas ? new Set() : new Set(visiveis.map((t) => t.id)))}
            aria-label="Selecionar todas"
          />
          <span className="tabular">
            {filtradas.length} {filtradas.length === 1 ? "transação" : "transações"}
          </span>
        </label>
        <span className="valor">
          Entradas <span className="text-entrada">{formatarBRL(totais.entradas, { sinal: true })}</span>
        </span>
        <span className="valor">
          Gastos <span className="text-texto">{formatarBRL(-totais.gastos)}</span>
        </span>
        {temFiltro && (
          <button type="button" onClick={limpar} className="text-texto-2 hover:text-texto ml-auto flex items-center gap-1">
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
                      { responsavelId: v === "ninguem" ? null : v },
                      v === "ninguem" ? "Responsável removido" : `Atribuído a ${dados.equipe.find((m) => m.id === v)?.nome}`,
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
