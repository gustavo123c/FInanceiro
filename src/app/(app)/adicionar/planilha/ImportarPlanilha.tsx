"use client";

import { ehOFX, lerOFX } from "@/lib/financas/ofx";
import { lerTexto } from "@/lib/ler-texto";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Undo2, Upload } from "lucide-react";
import {
  adivinharColunas,
  detectarColunas,
  lerCSV,
  lerPlanilha,
  sentidoProvavel,
  TEXTO_AVISO,
  type Campo,
  type Celula,
  type ItemImportado,
  type MapaColunas,
  type SentidoPositivo,
} from "@/lib/financas/planilha";
import { formatarBRL, parseValorBR } from "@/lib/financas/dinheiro";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import type { TipoMovimento } from "@/lib/financas/tipos";
import { desfazerImportacao, importarLote, verificarDuplicatas, type ItemParaSalvar } from "@/app/acoes-importacao";
import { emLotes, enviarLotes, MAX_LINHAS, TAMANHO_LOTE, type Lote } from "@/lib/importar-lotes";
import { semQueda } from "@/lib/acao-cliente";

interface Linha extends ItemImportado {
  chave: number;
  marcado: boolean;
  valorTexto: string;
}

/** Importação em andamento, parada no meio ou terminada. */
interface Envio {
  importacaoId: string;
  nomeArquivo: string;
  totalLido: number;
  total: number;
  lotes: Lote<ItemParaSalvar>[];
  prontos: number;
  situacao: "enviando" | "parou" | "concluido" | "desfazendo";
}

/** Quantas linhas entram na tela por vez: milhares de campos de uma vez travam o celular. */
const POR_VEZ = 100;
const numero = new Intl.NumberFormat("pt-BR");

/** Confere em partes: a planilha inteira não cabe em um pedido só. Devolve as posições repetidas, ou null se não deu para conferir. */
async function conferirRepetidas(itens: { data: string | null; valorCentavos: number; descricao: string }[]): Promise<number[] | null> {
  const repetidas: number[] = [];
  for (let i = 0; i < itens.length; i += 3000) {
    const r = await verificarDuplicatas(itens.slice(i, i + 3000)).catch(() => null);
    if (!r) return null;
    r.forEach((k) => repetidas.push(i + k));
  }
  return repetidas;
}

interface Arquivo {
  nome: string;
  abas: { nome: string; linhas: Celula[][] }[];
  aba: number;
}

const CAMPOS: { campo: Campo; rotulo: string }[] = [
  { campo: "data", rotulo: "Data" },
  { campo: "descricao", rotulo: "Descrição" },
  { campo: "valor", rotulo: "Valor" },
  { campo: "entrada", rotulo: "Valor de entrada" },
  { campo: "saida", rotulo: "Valor de saída" },
  { campo: "tipo", rotulo: "Tipo (entrada/saída)" },
  { campo: "categoria", rotulo: "Categoria" },
  { campo: "pessoa", rotulo: "Pessoa" },
];

const TIPOS: { valor: TipoMovimento; rotulo: string }[] = [
  { valor: "saida", rotulo: "− Saída" },
  { valor: "entrada", rotulo: "+ Entrada" },
  { valor: "investimento", rotulo: "Investimento" },
  { valor: "transferencia", rotulo: "Transferência" },
];

const COR_TIPO: Record<TipoMovimento, string> = {
  entrada: "text-entrada",
  saida: "text-texto",
  investimento: "text-invest",
  transferencia: "text-texto-2",
};

const centavosTexto = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const letraColuna = (i: number) => String.fromCharCode(65 + (i % 26));

async function lerArquivo(file: File): Promise<Arquivo["abas"]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith(".xls") && !nome.endsWith(".xlsx")) {
    throw new ErroLegivel("Arquivos .xls antigos não são aceitos. No Excel, use Salvar como → .xlsx ou .csv.");
  }
  if (nome.endsWith(".xlsx") || file.type.includes("spreadsheetml")) {
    const { default: lerExcel } = await import("read-excel-file/universal-single-thread");
    const abas = await lerExcel(await file.arrayBuffer());
    return abas.map((a) => ({ nome: a.sheet, linhas: a.data as Celula[][] }));
  }
  const texto = await lerTexto(file);
  if (nome.endsWith(".ofx") || nome.endsWith(".qfx") || ehOFX(texto)) return [{ nome: file.name, linhas: lerOFX(texto) }];
  return [{ nome: file.name, linhas: lerCSV(texto) }];
}

/** Erro com mensagem escrita para a pessoa; os outros viram um aviso comum. */
class ErroLegivel extends Error {}

export function ImportarPlanilha({ hoje, categorias, regras }: { hoje: string; categorias: string[]; regras: RegraCategorizacao[] }) {
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [mapa, setMapa] = useState<MapaColunas>({});
  const [linhaCabecalho, setLinhaCabecalho] = useState(-1);
  const [sentido, setSentido] = useState<SentidoPositivo>("saida");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [mostrarColunas, setMostrarColunas] = useState(false);
  const [soAvisos, setSoAvisos] = useState(false);
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [limite, setLimite] = useState(POR_VEZ);
  const [, iniciar] = useTransition();
  const ocupado = envio?.situacao === "enviando" || envio?.situacao === "desfazendo";

  // Fechar a aba no meio deixaria parte da planilha de fora: o navegador pergunta antes.
  useEffect(() => {
    if (!ocupado) return;
    const segurar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [ocupado]);
  const refInput = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);

  const celulas = arquivo?.abas[arquivo.aba]?.linhas ?? [];
  const cabecalho = linhaCabecalho >= 0 ? (celulas[linhaCabecalho] ?? []) : [];
  const largura = Math.max(0, ...celulas.slice(0, 30).map((l) => l.length));

  async function montar(cels: Celula[][], m: MapaColunas, cab: number, s: SentidoPositivo) {
    const itens = lerPlanilha(cels, { hoje, mapa: m, linhaCabecalho: cab, sentidoPositivo: s, categorias, regras });
    const comValor = itens.map((it, i) => ({ it, i })).filter((x) => x.it.valorCentavos !== null);
    if (itens.length > MAX_LINHAS)
      throw new ErroLegivel(
        `A planilha tem ${numero.format(itens.length)} lançamentos. O máximo por arquivo é ${numero.format(MAX_LINHAS)}: divida em partes, por ano, por exemplo.`,
      );
    const repetidas = await conferirRepetidas(comValor.map(({ it }) => ({ data: it.data, valorCentavos: it.valorCentavos!, descricao: it.descricao })));
    // Sem essa conferência, importar poderia duplicar tudo: melhor parar aqui.
    if (!repetidas) throw new ErroLegivel("Não deu para conferir se esses lançamentos já existem. Verifique sua internet e escolha o arquivo de novo.");
    const dup = new Set(repetidas.map((k) => comValor[k].i));
    setLimite(POR_VEZ);
    setLinhas(
      itens.map((it, i) => {
        const avisos = dup.has(i) ? [...it.avisos, "duplicata" as const] : it.avisos;
        return {
          ...it,
          avisos,
          chave: i,
          valorTexto: centavosTexto(it.valorCentavos),
          marcado: it.valorCentavos !== null && !avisos.includes("duplicata") && !avisos.includes("duplicata_no_arquivo"),
        };
      }),
    );
  }

  async function prepararAba(cels: Celula[][]) {
    const det = detectarColunas(cels);
    const cab = det?.linhaCabecalho ?? -1;
    const m = det?.mapa ?? adivinharColunas(cels, hoje);
    const s = sentidoProvavel(cels, m, cab);
    setLinhaCabecalho(cab);
    setMapa(m);
    setSentido(s);
    setMostrarColunas(!det); // sem cabeçalho reconhecido: mostra o mapeamento para conferir
    await montar(cels, m, cab, s);
  }

  /** Monta a lista de novo (outra aba, coluna ou sentido). Se falhar, limpa: a lista antiga não vale mais. */
  async function remontar(f: () => Promise<void>) {
    setErro(null);
    try {
      await f();
    } catch (e) {
      setArquivo(null);
      setLinhas([]);
      setErro(e instanceof ErroLegivel ? e.message : "Não foi possível ler esse arquivo.");
    }
  }

  async function escolher(file: File | undefined) {
    if (!file) return;
    setErro(null);
    setEnvio(null);
    setLendo(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new ErroLegivel("O arquivo passa de 10 MB.");
      const abas = (await lerArquivo(file)).filter((a) => a.linhas.some((l) => l.some((c) => c != null && c !== "")));
      if (!abas.length) throw new ErroLegivel("A planilha está vazia.");
      setArquivo({ nome: file.name, abas, aba: 0 });
      await prepararAba(abas[0].linhas);
    } catch (e) {
      setArquivo(null);
      setLinhas([]);
      setErro(e instanceof ErroLegivel ? e.message : "Não foi possível ler esse arquivo.");
    } finally {
      setLendo(false);
    }
  }

  function mudarLinha(chave: number, parcial: Partial<Linha>) {
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...parcial } : l)));
  }

  const marcadas = useMemo(() => linhas.filter((l) => l.marcado), [linhas]);
  const validas = useMemo(() => marcadas.filter((l) => (parseValorBR(l.valorTexto) ?? 0) > 0 && l.descricao.trim()), [marcadas]);
  const totais = useMemo(() => {
    let e = 0,
      s = 0,
      inv = 0;
    for (const l of validas) {
      const v = parseValorBR(l.valorTexto) ?? 0;
      if (l.tipo === "entrada") e += v;
      else if (l.tipo === "saida") s += v;
      else if (l.tipo === "investimento") inv += v;
    }
    return { e, s, inv };
  }, [validas]);
  const comAviso = linhas.filter((l) => l.avisos.length).length;
  const visiveis = soAvisos ? linhas.filter((l) => l.avisos.length) : linhas;
  const usaSentido = mapa.valor !== undefined && mapa.tipo === undefined;

  /** Envia do lote `inicio` em diante. O mesmo caminho serve para começar e para continuar depois de uma queda. */
  function enviar(e: Envio) {
    setErro(null);
    setEnvio({ ...e, situacao: "enviando" });
    iniciar(async () => {
      const r = await enviarLotes(e.lotes, {
        inicio: e.prontos,
        enviar: (lote, posicao) =>
          importarLote({ importacaoId: e.importacaoId, loteId: lote.id, ...posicao, nomeArquivo: e.nomeArquivo, totalLido: e.totalLido, itens: lote.itens }),
        aoAvancar: (prontos) => setEnvio((x) => x && { ...x, prontos }),
      });
      if (r.ok) {
        setEnvio({ ...e, prontos: e.lotes.length, situacao: "concluido" });
        setLinhas([]);
        setArquivo(null);
        return;
      }
      setErro(r.erro);
      setEnvio({ ...e, prontos: r.proximo, situacao: "parou" });
    });
  }

  function salvar() {
    const itens = validas.map((l) => ({
      data: l.data,
      descricao: l.descricao.trim().slice(0, 120),
      valorCentavos: parseValorBR(l.valorTexto)!,
      tipo: l.tipo,
      categoria: l.tipo === "saida" ? l.categoria : null,
      pessoa: l.pessoa?.trim() || null,
      ehPagamentoFatura: l.ehPagamentoFatura,
    }));
    enviar({
      importacaoId: crypto.randomUUID(),
      nomeArquivo: (arquivo?.nome ?? "planilha").slice(0, 200),
      totalLido: linhas.length,
      total: itens.length,
      lotes: emLotes(itens),
      prontos: 0,
      situacao: "enviando",
    });
  }

  function desfazer(e: Envio) {
    setErro(null);
    setEnvio({ ...e, situacao: "desfazendo" });
    iniciar(async () => {
      for (;;) {
        const r = await semQueda(() => desfazerImportacao(e.importacaoId));
        if (!r.ok) {
          setErro(r.erro);
          return setEnvio(e);
        }
        if (!r.faltam) return setEnvio(null);
      }
    });
  }

  // ---------- Salvando e depois de salvar ----------
  if (envio) {
    const salvos = Math.min(envio.prontos * TAMANHO_LOTE, envio.total);
    const { situacao } = envio;
    return (
      <section aria-label="Importação" className="solta space-y-4 pt-5">
        <div aria-live="polite">
          <p className="titulo-secao flex items-center gap-2">
            {situacao === "concluido" && <CheckCircle2 className="text-entrada size-5 shrink-0" aria-hidden />}
            {situacao === "parou" && <AlertTriangle className="text-alerta size-5 shrink-0" aria-hidden />}
            {situacao === "enviando" && "Salvando os lançamentos"}
            {situacao === "desfazendo" && "Desfazendo a importação"}
            {situacao === "parou" && "A importação parou no meio"}
            {situacao === "concluido" && `${numero.format(envio.total)} ${envio.total === 1 ? "lançamento importado" : "lançamentos importados"}`}
          </p>
          {situacao !== "concluido" && (
            <p className="text-texto-2 valor mt-1 text-[14px]">
              {numero.format(salvos)} de {numero.format(envio.total)} salvos
              {situacao === "enviando" && ". Deixe esta tela aberta."}
            </p>
          )}
        </div>
        {situacao !== "concluido" && <progress className="medidor-envio" max={envio.lotes.length} value={envio.prontos} aria-label="Lançamentos salvos" />}
        {erro && (
          <p role="alert" className="text-perigo text-[14px]">
            {erro}
          </p>
        )}
        {!ocupado && (
          <div className="flex flex-wrap gap-2">
            {situacao === "parou" ? (
              <button type="button" className="btn btn-primario" onClick={() => enviar(envio)}>
                {envio.prontos ? "Continuar de onde parou" : "Tentar de novo"}
              </button>
            ) : (
              <Link href="/transacoes" className="btn btn-primario">
                Ver lançamentos
              </Link>
            )}
            {situacao === "parou" && envio.prontos === 0 ? (
              // Desfazer antes de voltar: a resposta pode ter se perdido com o lote já salvo.
              <button type="button" className="btn btn-secundario" onClick={() => desfazer(envio)}>
                Voltar à revisão
              </button>
            ) : (
              <button type="button" className="btn btn-secundario" onClick={() => desfazer(envio)}>
                <Undo2 className="size-4" aria-hidden /> Desfazer importação
              </button>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* ---------- Envio ---------- */}
      {!arquivo && (
        <>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastando(false);
              escolher(e.dataTransfer.files[0]);
            }}
            className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center transition-colors duration-150 ${arrastando ? "border-marca bg-marca-suave" : "border-borda-forte"}`}
          >
            <Upload className="text-texto-2 size-7" aria-hidden />
            <span className="text-lg font-semibold">{lendo ? "Lendo o arquivo…" : "Escolher arquivo"}</span>
            <span className="text-texto-2 text-sm">ou arraste o arquivo aqui · Excel (.xlsx), CSV ou OFX</span>
            <input
              ref={refInput}
              type="file"
              className="sr-only"
              accept=".xlsx,.csv,.tsv,.txt,.ofx,.qfx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => escolher(e.target.files?.[0])}
              disabled={lendo}
            />
          </label>
          <a href="/modelo-planilha.csv" download className="text-marca flex min-h-11 items-center justify-center gap-2 text-sm font-medium">
            <Download className="size-4" /> Baixar planilha modelo
          </a>
          <p className="text-texto-3 text-center text-xs">A planilha é lida aqui no seu navegador. Só os lançamentos que você confirmar são salvos.</p>
        </>
      )}

      {erro && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-[14px] p-3 text-sm">
          {erro}
        </p>
      )}

      {/* ---------- Revisão ---------- */}
      {arquivo && (
        <>
          <div className="solta border-b-borda flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-4">
            <FileSpreadsheet className="text-texto-2 size-5" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{arquivo.nome}</p>
              <p className="text-texto-2 text-sm">
                {lendo ? "Lendo…" : `${numero.format(linhas.length)} lançamentos encontrados${comAviso ? ` · ${numero.format(comAviso)} com aviso` : ""}`}
              </p>
            </div>
            {arquivo.abas.length > 1 && (
              <select
                className="campo w-auto py-2"
                value={arquivo.aba}
                aria-label="Aba da planilha"
                onChange={(e) => {
                  const aba = Number(e.target.value);
                  setArquivo({ ...arquivo, aba });
                  void remontar(() => prepararAba(arquivo.abas[aba].linhas));
                }}
              >
                {arquivo.abas.map((a, i) => (
                  <option key={a.nome + i} value={i}>
                    {a.nome}
                  </option>
                ))}
              </select>
            )}
            <button
              className="text-marca text-sm font-medium"
              onClick={() => {
                setArquivo(null);
                setLinhas([]);
              }}
            >
              Trocar arquivo
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button className="text-marca font-medium underline" onClick={() => setMostrarColunas(!mostrarColunas)}>
              {mostrarColunas ? "Esconder colunas" : "As colunas estão certas?"}
            </button>
            {usaSentido && (
              <label className="flex items-center gap-2">
                Valores positivos são
                <select
                  className="campo w-auto py-1.5"
                  value={sentido}
                  onChange={(e) => {
                    const s = e.target.value as SentidoPositivo;
                    setSentido(s);
                    void remontar(() => montar(celulas, mapa, linhaCabecalho, s));
                  }}
                >
                  <option value="saida">gastos</option>
                  <option value="entrada">entradas</option>
                </select>
              </label>
            )}
            {comAviso > 0 && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={soAvisos}
                  onChange={(e) => {
                    setSoAvisos(e.target.checked);
                    setLimite(POR_VEZ);
                  }}
                  className="size-4 accent-[var(--marca)]"
                />
                Mostrar só os com aviso
              </label>
            )}
          </div>

          {mostrarColunas && (
            <div className="border-borda grid gap-3 border-b pb-4 sm:grid-cols-2 lg:grid-cols-4">
              {CAMPOS.map(({ campo, rotulo }) => (
                <label key={campo} className="space-y-1 text-sm">
                  <span className="text-texto-2">{rotulo}</span>
                  <select
                    className="campo py-2"
                    value={mapa[campo] ?? ""}
                    onChange={(e) => {
                      const m = { ...mapa, [campo]: e.target.value === "" ? undefined : Number(e.target.value) };
                      setMapa(m);
                      void remontar(() => montar(celulas, m, linhaCabecalho, sentido));
                    }}
                  >
                    <option value="">— não tem —</option>
                    {Array.from({ length: largura }, (_, i) => (
                      <option key={i} value={i}>
                        Coluna {letraColuna(i)}
                        {cabecalho[i] ? `: ${String(cabecalho[i]).slice(0, 24)}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          {linhas.length > 0 && (
            <div className="flex items-center gap-3 px-1 text-sm">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--marca)]"
                  checked={marcadas.length === linhas.length}
                  onChange={(e) => setLinhas((ls) => ls.map((l) => ({ ...l, marcado: e.target.checked })))}
                />
                Marcar todos
              </label>
            </div>
          )}

          <ul className="divide-borda border-borda divide-y border-y">
            {visiveis.slice(0, limite).map((l) => (
              <li
                key={l.chave}
                className={`grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 py-3 lg:grid-cols-[auto_9rem_1fr_8rem_9rem_12rem_10rem] lg:items-center ${l.marcado ? "" : "opacity-60"}`}
              >
                <input
                  type="checkbox"
                  aria-label={`Importar ${l.descricao}`}
                  className="mt-2 size-5 accent-[var(--marca)] lg:mt-0"
                  checked={l.marcado}
                  onChange={(e) => mudarLinha(l.chave, { marcado: e.target.checked })}
                />
                <div className="col-start-2 grid grid-cols-2 gap-2 lg:contents">
                  <input
                    type="date"
                    aria-label="Data"
                    className="campo py-2 text-sm"
                    value={l.data ?? ""}
                    max={hoje}
                    onChange={(e) =>
                      mudarLinha(l.chave, { data: e.target.value || null, avisos: l.avisos.filter((a) => a !== "data_nao_encontrada" || !e.target.value) })
                    }
                  />
                  <input
                    aria-label="Descrição"
                    className="campo col-span-2 row-start-1 py-2 text-sm lg:col-span-1 lg:row-start-auto"
                    value={l.descricao}
                    onChange={(e) => mudarLinha(l.chave, { descricao: e.target.value })}
                  />
                  <input
                    aria-label="Valor"
                    inputMode="decimal"
                    className={`campo py-2 text-right text-sm font-semibold ${COR_TIPO[l.tipo]}`}
                    value={l.valorTexto}
                    placeholder="0,00"
                    onChange={(e) => {
                      const ok = (parseValorBR(e.target.value) ?? 0) > 0;
                      mudarLinha(l.chave, {
                        valorTexto: e.target.value,
                        avisos: ok ? l.avisos.filter((a) => a !== "valor_ilegivel") : l.avisos,
                        ...(ok && l.avisos.includes("valor_ilegivel") ? { marcado: true } : {}),
                      });
                    }}
                  />
                  <select
                    aria-label="Tipo"
                    className="campo py-2 text-sm"
                    value={l.tipo}
                    onChange={(e) => mudarLinha(l.chave, { tipo: e.target.value as TipoMovimento })}
                  >
                    {TIPOS.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </option>
                    ))}
                  </select>
                  {l.tipo === "saida" ? (
                    <select
                      aria-label="Categoria"
                      className="campo py-2 text-sm"
                      value={l.categoria ?? ""}
                      onChange={(e) => mudarLinha(l.chave, { categoria: e.target.value || null, ehPagamentoFatura: e.target.value === "Cartão de crédito" })}
                    >
                      <option value="">Sem categoria</option>
                      {[...new Set([...categorias, ...(l.categoria ? [l.categoria] : [])])].map((c) => (
                        <option key={c} value={c}>
                          {c}
                          {categorias.includes(c) ? "" : " (nova)"}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="hidden lg:block" />
                  )}
                  <input
                    aria-label="Pessoa"
                    className="campo py-2 text-sm"
                    placeholder="Pessoa"
                    value={l.pessoa ?? ""}
                    onChange={(e) => mudarLinha(l.chave, { pessoa: e.target.value || null })}
                  />
                </div>
                {l.avisos.length > 0 && (
                  <p className="col-start-2 flex flex-wrap items-center gap-1.5 text-xs lg:col-span-6">
                    <AlertTriangle className="text-alerta size-3.5" />
                    {l.avisos.map((a) => (
                      <span key={a} className="bg-alerta-suave rounded-full px-2 py-0.5 font-medium">
                        {TEXTO_AVISO[a]}
                      </span>
                    ))}
                    <span className="text-texto-3">linha {l.linha}</span>
                  </p>
                )}
              </li>
            ))}
          </ul>

          {visiveis.length > limite && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className="btn btn-secundario" onClick={() => setLimite(limite + POR_VEZ)}>
                Mostrar mais {numero.format(Math.min(POR_VEZ, visiveis.length - limite))}
              </button>
              <p className="text-texto-2 text-[13px]">
                Faltam {numero.format(visiveis.length - limite)} na lista. Os marcados são salvos mesmo sem aparecer aqui.
              </p>
            </div>
          )}

          {linhas.length === 0 && !lendo && (
            <p className="bg-superficie-2 text-texto-2 rounded-[14px] p-4 text-sm">
              Não achei lançamentos. Confira em “As colunas estão certas?” qual coluna tem a data, a descrição e o valor.
            </p>
          )}

          {/* Barra de salvar */}
          <div className="bg-superficie ring-borda sticky bottom-24 z-10 flex flex-wrap items-center gap-3 rounded-[14px] p-3 shadow-lg ring-1 md:bottom-4">
            <p className="flex-1 text-sm">
              <span className="font-semibold">{numero.format(validas.length)} selecionados</span>
              <span className="text-texto-2 block">
                <span className="text-entrada">+ {formatarBRL(totais.e)}</span> · <span className="text-texto">− {formatarBRL(totais.s)}</span>
                {totais.inv > 0 && (
                  <>
                    {" "}
                    · <span className="text-invest">{formatarBRL(totais.inv)} investido</span>
                  </>
                )}
              </span>
            </p>
            <button className="btn btn-primario" disabled={!validas.length || lendo} onClick={salvar}>
              Salvar {numero.format(validas.length)}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
