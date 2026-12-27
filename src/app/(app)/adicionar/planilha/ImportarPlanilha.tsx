"use client";

import { useCallback, useMemo, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { adivinharColunas, detectarColunas, type MapaColunas } from "@/lib/financas/planilha-colunas";
import type { Celula } from "@/lib/financas/planilha-celulas";
import { lerPlanilha, sentidoProvavel, type SentidoPositivo } from "@/lib/financas/planilha";
import { formatarBRL, parseValorBR } from "@/lib/financas/dinheiro";
import type { RegraCategorizacao } from "@/lib/financas/categorias";
import { MAX_LINHAS } from "@/lib/importar-lotes";
import { conferirRepetidas, ErroLegivel, lerArquivo, numero, type Arquivo } from "./arquivo";
import { ColunasDaPlanilha } from "./ColunasDaPlanilha";
import { TelaEnvio, useEnvio } from "./Envio";
import { EscolherArquivo } from "./EscolherArquivo";
import { LinhaDaPlanilha, type Linha } from "./LinhaDaPlanilha";

/** Quantas linhas entram na tela por vez: milhares de campos de uma vez travam o celular. */
const POR_VEZ = 100;

const centavosTexto = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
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
  const [limite, setLimite] = useState(POR_VEZ);
  const { envio, comecar, enviar, desfazer, fechar } = useEnvio({
    onErro: setErro,
    onConcluir: () => {
      setLinhas([]);
      setArquivo(null);
    },
  });

  const celulas = arquivo?.abas[arquivo.aba]?.linhas ?? [];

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
    fechar();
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

  const mudarLinha = useCallback(
    (chave: number, parcial: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...parcial } : l))),
    [],
  );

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

  function salvar() {
    const itens = validas.map((l) => ({
      data: l.data,
      descricao: l.descricao.trim().slice(0, 120),
      valorCentavos: parseValorBR(l.valorTexto)!,
      tipo: l.tipo,
      categoria: l.tipo === "saida" ? l.categoria : null,
      pessoa: l.pessoa?.trim() || null,
      formaPagamento: l.formaPagamento,
      observacao: l.observacao,
      ehPagamentoFatura: l.ehPagamentoFatura,
    }));
    comecar(itens, arquivo?.nome ?? "planilha", linhas.length);
  }

  if (envio) return <TelaEnvio envio={envio} erro={erro} onEnviar={enviar} onDesfazer={desfazer} />;

  return (
    <div className="space-y-4">
      {/* ---------- Envio ---------- */}
      {!arquivo && <EscolherArquivo lendo={lendo} onEscolher={escolher} />}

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
              className="text-marca min-h-11 text-sm font-medium md:min-h-0"
              onClick={() => {
                setArquivo(null);
                setLinhas([]);
              }}
            >
              Trocar arquivo
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button className="text-marca min-h-11 font-medium underline md:min-h-0" onClick={() => setMostrarColunas(!mostrarColunas)}>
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
            <ColunasDaPlanilha
              celulas={celulas}
              linhaCabecalho={linhaCabecalho}
              mapa={mapa}
              onMudar={(m) => {
                setMapa(m);
                void remontar(() => montar(celulas, m, linhaCabecalho, sentido));
              }}
            />
          )}

          {linhas.length > 0 && (
            <div className="flex items-center gap-3 text-sm">
              <label className="flex min-h-11 items-center gap-3 font-medium md:min-h-0">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--marca)]"
                  checked={marcadas.length === linhas.length}
                  onChange={(e) => setLinhas((ls) => ls.map((l) => ({ ...l, marcado: e.target.checked })))}
                />
                Marcar todos
              </label>
            </div>
          )}

          <ul className="divide-borda border-borda divide-y border-y">
            {visiveis.slice(0, limite).map((l) => (
              <LinhaDaPlanilha key={l.chave} linha={l} hoje={hoje} categorias={categorias} onMudar={mudarLinha} />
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
