"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Search, Tag, Trash2, X } from "lucide-react";
import type { TransacaoVista } from "@/lib/tipos-app";
import type { ModoCartao, TipoMovimento } from "@/lib/financas/tipos";
import { contaComoSaida } from "@/lib/financas/calculos";
import { normalizar } from "@/lib/financas/texto";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { alterarCategoriaEmMassa } from "@/app/acoes";
import { baixar, paraCSV } from "@/lib/exportar";
import { ListaTransacoes } from "@/components/ListaTransacoes";
import { useApp } from "@/components/app/contexto";
import { FiltroOpcoes, FiltroValor } from "./Filtro";

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "Gastos" },
  { valor: "entrada", rotulo: "Entradas" },
  { valor: "investimento", rotulo: "Investimentos" },
  { valor: "transferencia", rotulo: "Transferências" },
];
const PAGINA = 200;

export function TelaTransacoes({
  transacoes,
  hoje,
  modo,
  rotuloMes,
  mes,
  inicial,
}: {
  transacoes: TransacaoVista[];
  hoje: string;
  modo: ModoCartao;
  rotuloMes: string;
  mes: string;
  inicial: { q?: string; categoria?: string; pessoa?: string; focar?: boolean };
}) {
  const { dados, toast, excluir } = useApp();
  const [q, setQ] = useState(inicial.q ?? "");
  const [tipos, setTipos] = useState(new Set<TipoMovimento>());
  const [cats, setCats] = useState(new Set<string>(inicial.categoria ? [inicial.categoria] : []));
  const [pessoas, setPessoas] = useState(new Set<string>(inicial.pessoa ? [inicial.pessoa] : []));
  const [contas, setContas] = useState(new Set<string>());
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
  const opcoesConta = useMemo(() => dados.contas.map((c) => ({ valor: c.id, rotulo: c.nome })), [dados.contas]);

  const termo = normalizar(q);
  const filtradas = useMemo(
    () =>
      transacoes.filter((t) => {
        if (termo) {
          const alvo = normalizar(
            `${t.descricao} ${t.categoria ?? ""} ${t.pessoa ?? ""} ${t.observacao ?? ""} ${(t.valorCentavos / 100).toFixed(2).replace(".", ",")}`,
          );
          if (!termo.split(" ").every((p) => alvo.includes(p))) return false;
        }
        if (tipos.size && !tipos.has(t.tipo)) return false;
        if (cats.size && (t.tipo !== "saida" || !cats.has(t.categoria ?? "Sem categoria"))) return false;
        if (pessoas.size && (!t.pessoa || !pessoas.has(t.pessoa))) return false;
        if (contas.size && (!t.contaId || !contas.has(t.contaId))) return false;
        if (vmin !== null && t.valorCentavos < vmin) return false;
        if (vmax !== null && t.valorCentavos > vmax) return false;
        return true;
      }),
    [transacoes, termo, tipos, cats, pessoas, contas, vmin, vmax],
  );

  const totais = useMemo(() => {
    let entradas = 0;
    let gastos = 0;
    for (const t of filtradas) {
      if (t.tipo === "entrada") entradas += t.valorCentavos;
      else if (t.tipo === "saida" && contaComoSaida(t, modo)) gastos += t.valorCentavos;
    }
    return { entradas, gastos };
  }, [filtradas, modo]);

  const temFiltro = !!termo || tipos.size + cats.size + pessoas.size + contas.size > 0 || vmin !== null || vmax !== null;
  function limpar() {
    setQ("");
    setTipos(new Set());
    setCats(new Set());
    setPessoas(new Set());
    setContas(new Set());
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

  const visiveis = filtradas.slice(0, limite);
  const selecionadas = filtradas.filter((t) => sel.has(t.id));
  const todasMarcadas = visiveis.length > 0 && visiveis.every((t) => sel.has(t.id));

  return (
    <div className="mx-auto max-w-[880px]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight md:text-[32px]">Transações</h1>
          <p className="text-texto-2 text-[13px]">{rotuloMes}</p>
        </div>
        <button
          type="button"
          className="btn btn-secundario btn-sm"
          onClick={() => baixar(`transacoes-${mes}.csv`, paraCSV(filtradas))}
          disabled={!filtradas.length}
        >
          <Download className="size-4" aria-hidden /> Exportar CSV
        </button>
      </div>

      <div className="bg-fundo/95 sticky top-16 z-20 -mx-4 space-y-3 px-4 pt-1 pb-3 backdrop-blur-md md:-mx-6 md:px-6">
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
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 md:flex-wrap md:overflow-visible">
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
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-[var(--marca)]"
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

      {filtradas.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">{temFiltro ? "Nenhuma transação com esses filtros" : `Nada lançado em ${rotuloMes.toLowerCase()}`}</p>
          <p className="text-texto-2 mt-1 text-[13px]">{temFiltro ? "Tente outro termo ou limpe os filtros." : "Aperte N para adicionar o primeiro."}</p>
          {temFiltro && (
            <button type="button" onClick={limpar} className="btn btn-secundario btn-sm mt-4">
              Limpar filtros
            </button>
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
            className="bg-superficie flex w-full max-w-xl items-center gap-1 rounded-2xl p-1.5 pl-4 shadow-[var(--sombra-flutuante)]"
          >
            <span className="tabular flex-1 text-[14px] font-medium">
              {sel.size} {sel.size === 1 ? "selecionada" : "selecionadas"}
            </span>
            <label className="relative">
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
                  const antes = selecionadas.map((t) => ({ id: t.id, categoriaId: t.categoriaId }));
                  await alterarCategoriaEmMassa(ids, cat.id);
                  setSel(new Set());
                  toast({
                    mensagem: `${ids.length} movida${ids.length === 1 ? "" : "s"} para ${cat.nome}`,
                    acao: {
                      rotulo: "Desfazer",
                      executar: async () => {
                        const porCat = new Map<string, string[]>();
                        antes.forEach((a) => a.categoriaId && porCat.set(a.categoriaId, [...(porCat.get(a.categoriaId) ?? []), a.id]));
                        for (const [c, lista] of porCat) await alterarCategoriaEmMassa(lista, c);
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
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => baixar(`transacoes-selecionadas.csv`, paraCSV(selecionadas))}>
              <Download className="size-4" aria-hidden /> <span className="hidden sm:inline">Exportar</span>
            </button>
            <button
              type="button"
              className="btn btn-fantasma btn-sm text-perigo"
              onClick={async () => {
                const ids = [...sel];
                setSel(new Set());
                await excluir(ids);
              }}
            >
              <Trash2 className="size-4" aria-hidden /> <span className="hidden sm:inline">Excluir</span>
            </button>
            <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label="Limpar seleção" onClick={() => setSel(new Set())}>
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
