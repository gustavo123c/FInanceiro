"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, Share2, X } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Retrospectiva } from "@/lib/financas/retrospectiva";
import type { RetrospectivaAno } from "@/lib/financas/retrospectiva-ano";
import { mesCurto, nomeMes as nomeDoMes } from "@/lib/financas/periodo";
import { useApp } from "@/components/app/contexto";

const DURACAO = 5500;
const nadaAssinar = () => () => {};
const pct = (f: number) => `${Math.round(f * 100)}%`;

interface Tela {
  fundo: string;
  conteudo: React.ReactNode;
}

function Grande({ children, tom }: { children: React.ReactNode; tom?: "bom" | "ruim" }) {
  return (
    <p
      className={`valor story-item text-[44px] leading-none font-semibold tracking-tight sm:text-[56px] ${tom === "bom" ? "text-[#7ee2a8]" : tom === "ruim" ? "text-[#ff9a9a]" : ""}`}
    >
      {children}
    </p>
  );
}
const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <p className="story-item text-[15px] font-medium tracking-wide text-white/70 uppercase">{children}</p>
);
const Texto = ({ children }: { children: React.ReactNode }) => <p className="story-item text-[20px] leading-snug text-white/90 sm:text-[22px]">{children}</p>;

function montarTelas(r: Retrospectiva, nomeMes: string): Tela[] {
  const telas: Tela[] = [
    {
      fundo: "linear-gradient(160deg,#3654e0,#7b93ff 55%,#121636)",
      conteudo: (
        <>
          <Rotulo>Retrospectiva</Rotulo>
          <p className="story-item text-[40px] leading-tight font-semibold sm:text-[52px]">Seu {nomeMes} em números</p>
          <Texto>
            {r.lancamentos} {r.lancamentos === 1 ? "lançamento" : "lançamentos"} em {r.dias} dias.
          </Texto>
        </>
      ),
    },
    {
      fundo: "linear-gradient(160deg,#0f5132,#1f9d63 60%,#0b1f16)",
      conteudo: (
        <>
          <Rotulo>Entrou</Rotulo>
          <Grande>{formatarBRL(r.entradas)}</Grande>
          <Rotulo>Saiu</Rotulo>
          <Grande>{formatarBRL(r.gastos)}</Grande>
          <Texto>
            {r.saldo >= 0 ? (
              <>
                Sobrou <b>{formatarBRL(r.saldo)}</b>
                {r.taxaEconomia !== null ? ` — ${pct(r.taxaEconomia)} do que entrou.` : "."}
              </>
            ) : (
              <>
                Faltou <b>{formatarBRL(-r.saldo)}</b>: saiu mais do que entrou.
              </>
            )}
          </Texto>
        </>
      ),
    },
  ];
  if (r.categoria)
    telas.push({
      fundo: "linear-gradient(160deg,#7a2e8c,#c05fd6 60%,#1f0f26)",
      conteudo: (
        <>
          <Rotulo>Onde mais foi dinheiro</Rotulo>
          <p className="story-item text-[40px] leading-tight font-semibold sm:text-[52px]">{r.categoria.nome}</p>
          <Grande>{formatarBRL(r.categoria.total)}</Grande>
          <Texto>{pct(r.categoria.fracao)} de tudo o que você gastou.</Texto>
        </>
      ),
    });
  if (r.maiorGasto)
    telas.push({
      fundo: "linear-gradient(160deg,#9a3412,#f97316 60%,#261007)",
      conteudo: (
        <>
          <Rotulo>Maior gasto</Rotulo>
          <Grande>{formatarBRL(r.maiorGasto.valor)}</Grande>
          <Texto>
            {r.maiorGasto.descricao}, no dia {Number(r.maiorGasto.data.slice(8))}.
          </Texto>
        </>
      ),
    });
  if (r.lugar || r.diaDaSemana)
    telas.push({
      fundo: "linear-gradient(160deg,#0e7490,#22b8cf 60%,#06222a)",
      conteudo: (
        <>
          {r.lugar && (
            <>
              <Rotulo>Seu lugar do mês</Rotulo>
              <p className="story-item text-[36px] leading-tight font-semibold sm:text-[46px]">{r.lugar.nome}</p>
              <Texto>
                {r.lugar.vezes} vezes, {formatarBRL(r.lugar.total)} no total.
              </Texto>
            </>
          )}
          {r.diaDaSemana && (
            <>
              <Rotulo>Dia mais caro</Rotulo>
              <p className="story-item text-[36px] leading-tight font-semibold capitalize sm:text-[46px]">{r.diaDaSemana.nome}</p>
              <Texto>Somando todas, foram {formatarBRL(r.diaDaSemana.total)}.</Texto>
            </>
          )}
        </>
      ),
    });
  telas.push({
    fundo: "linear-gradient(160deg,#334155,#64748b 60%,#0b1120)",
    conteudo: (
      <>
        {r.comparacao && (
          <>
            <Rotulo>Comparado ao mês anterior</Rotulo>
            <Grande tom={r.comparacao.variacao <= 0 ? "bom" : "ruim"}>
              {r.comparacao.variacao <= 0 ? "▼" : "▲"} {pct(Math.abs(r.comparacao.variacao))}
            </Grande>
            <Texto>{r.comparacao.variacao <= 0 ? "de gastos a menos. Mandou bem!" : "de gastos a mais."}</Texto>
          </>
        )}
        <Rotulo>Dias sem gastar nada</Rotulo>
        <Grande>{r.diasSemGastar}</Grande>
        {r.investido > 0 && <Texto>E ainda investiu {formatarBRL(r.investido)}.</Texto>}
      </>
    ),
  });
  return telas;
}

const MEDALHAS = ["🥇", "🥈", "🥉"];

/** Retrospectiva do ano: mesmas telas animadas, com os destaques de janeiro a dezembro. */
function montarTelasAno(a: RetrospectivaAno): Tela[] {
  const maxGasto = Math.max(1, ...a.meses.map((m) => m.gastos));
  const telas: Tela[] = [
    {
      fundo: "linear-gradient(160deg,#3654e0,#b18cff 55%,#140f2e)",
      conteudo: (
        <>
          <Rotulo>Retrospectiva do ano</Rotulo>
          <p className="story-item text-[56px] leading-none font-semibold sm:text-[72px]">Seu {a.ano}</p>
          <Texto>
            {a.lancamentos} {a.lancamentos === 1 ? "lançamento" : "lançamentos"} em {a.meses.filter((m) => m.temDados).length}{" "}
            {a.meses.filter((m) => m.temDados).length === 1 ? "mês" : "meses"}. Vamos ver como foi?
          </Texto>
        </>
      ),
    },
    {
      fundo: "linear-gradient(160deg,#0f5132,#1f9d63 60%,#0b1f16)",
      conteudo: (
        <>
          <Rotulo>Entrou no ano</Rotulo>
          <Grande>{formatarBRL(a.entradas)}</Grande>
          <Rotulo>Saiu</Rotulo>
          <Grande>{formatarBRL(a.gastos)}</Grande>
          <Texto>
            {a.saldo >= 0 ? (
              <>
                Sobrou <b>{formatarBRL(a.saldo)}</b>
                {a.taxaEconomia !== null ? `: ${pct(a.taxaEconomia)} de tudo o que entrou.` : "."}
              </>
            ) : (
              <>
                Faltou <b>{formatarBRL(-a.saldo)}</b> no ano: saiu mais do que entrou.
              </>
            )}
          </Texto>
        </>
      ),
    },
    {
      fundo: "linear-gradient(160deg,#0e7490,#22b8cf 60%,#06222a)",
      conteudo: (
        <>
          <Rotulo>Mês a mês</Rotulo>
          {/* Barras dos gastos de cada mês; o mais caro em destaque */}
          <div
            className="story-item flex h-40 items-end gap-1.5"
            role="img"
            aria-label={a.meses.map((m) => `${nomeDoMes(m.mes)} ${formatarBRL(m.gastos)}`).join(", ")}
          >
            {a.meses.map((m) => (
              <div key={m.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span
                  className="barra-sobe w-full rounded-t-[4px]"
                  style={{
                    height: `${Math.max(3, (m.gastos / maxGasto) * 100)}%`,
                    background: m.mes === a.mesMaisCaro?.mes ? "#fff" : "rgba(255,255,255,0.4)",
                  }}
                />
                <span className="text-[10px] text-white/70">{mesCurto(m.mes).slice(0, 1).toUpperCase()}</span>
              </div>
            ))}
          </div>
          {a.mesMaisCaro && (
            <Texto>
              Mês mais caro: <b>{nomeDoMes(a.mesMaisCaro.mes).toLowerCase()}</b>, com {formatarBRL(a.mesMaisCaro.gastos)} em gastos.
            </Texto>
          )}
          {a.mesQueMaisSobrou && a.mesQueMaisSobrou.saldo > 0 && (
            <Texto>
              Onde mais sobrou: <b>{nomeDoMes(a.mesQueMaisSobrou.mes).toLowerCase()}</b> ({formatarBRL(a.mesQueMaisSobrou.saldo)}).
            </Texto>
          )}
        </>
      ),
    },
  ];
  if (a.categorias.length)
    telas.push({
      fundo: "linear-gradient(160deg,#7a2e8c,#c05fd6 60%,#1f0f26)",
      conteudo: (
        <>
          <Rotulo>Pódio das categorias</Rotulo>
          <ol className="space-y-4">
            {a.categorias.map((c, k) => (
              <li key={c.nome} className="story-item flex items-center gap-3">
                <span className="text-[34px] leading-none" aria-hidden>
                  {MEDALHAS[k]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[24px] leading-tight font-semibold">{c.nome}</span>
                  <span className="valor text-[15px] text-white/80">
                    {formatarBRL(c.total)} · {pct(c.fracao)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  if (a.maiorGasto || a.lugar)
    telas.push({
      fundo: "linear-gradient(160deg,#9a3412,#f97316 60%,#261007)",
      conteudo: (
        <>
          {a.maiorGasto && (
            <>
              <Rotulo>Maior gasto do ano</Rotulo>
              <Grande>{formatarBRL(a.maiorGasto.valor)}</Grande>
              <Texto>
                {a.maiorGasto.descricao}, em {Number(a.maiorGasto.data.slice(8))} de {nomeDoMes(a.maiorGasto.data.slice(0, 7)).toLowerCase()}.
              </Texto>
            </>
          )}
          {a.lugar && (
            <>
              <Rotulo>Seu lugar do ano</Rotulo>
              <p className="story-item text-[34px] leading-tight font-semibold sm:text-[44px]">{a.lugar.nome}</p>
              <Texto>
                {a.lugar.vezes} vezes, {formatarBRL(a.lugar.total)} no total.
              </Texto>
            </>
          )}
        </>
      ),
    });
  telas.push({
    fundo: "linear-gradient(160deg,#334155,#64748b 60%,#0b1120)",
    conteudo: (
      <>
        <Rotulo>Dias sem gastar nada</Rotulo>
        <Grande tom="bom">{a.diasSemGastar}</Grande>
        <Texto>de {a.diasContados} dias com o app em uso.</Texto>
        {a.investido > 0 && <Texto>E você ainda investiu {formatarBRL(a.investido)} no ano.</Texto>}
      </>
    ),
  });
  return telas;
}

export function textoAnoParaCompartilhar(a: RetrospectivaAno) {
  const linhas = [`Meu ${a.ano} no Saldo:`, `• Entrou ${formatarBRL(a.entradas)}, saiu ${formatarBRL(a.gastos)}`];
  if (a.taxaEconomia !== null && a.saldo > 0) linhas.push(`• Guardei ${pct(a.taxaEconomia)} do que entrou`);
  if (a.categorias[0]) linhas.push(`• Categoria campeã: ${a.categorias[0].nome} (${pct(a.categorias[0].fracao)})`);
  linhas.push(`• ${a.diasSemGastar} dias sem gastar nada`);
  return linhas.join("\n").replace(/ /g, " ");
}

export function textoParaCompartilhar(r: Retrospectiva, nomeMes: string) {
  const linhas = [`Meu ${nomeMes} no Saldo:`, `• Entrou ${formatarBRL(r.entradas)}, saiu ${formatarBRL(r.gastos)}`];
  if (r.taxaEconomia !== null && r.saldo > 0) linhas.push(`• Guardei ${pct(r.taxaEconomia)} do que entrou`);
  if (r.categoria) linhas.push(`• Mais gasto em ${r.categoria.nome} (${pct(r.categoria.fracao)})`);
  linhas.push(`• ${r.diasSemGastar} dias sem gastar nada`);
  return linhas.join("\n").replace(/ /g, " ");
}

type PropsStories = { voltar: string } & ({ r: Retrospectiva; nomeMes: string } | { ano: RetrospectivaAno });

export function Stories(props: PropsStories) {
  const { voltar } = props;
  const router = useRouter();
  const { toast } = useApp();
  const ehAno = "ano" in props;
  // No ano, "nomeMes" vira "2026": os textos ("Fechou 2026!", "Meu 2026") servem para os dois.
  const nomeMes = ehAno ? String(props.ano.ano) : props.nomeMes;
  const telas = ehAno ? montarTelasAno(props.ano) : montarTelas(props.r, props.nomeMes);
  const total = telas.length + 1; // + tela final
  const [i, setI] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const inicio = useRef(0);
  const acumulado = useRef(0);

  const ir = useCallback(
    (n: number) => {
      if (n < 0) n = 0;
      if (n >= total) return;
      acumulado.current = 0;
      inicio.current = performance.now();
      setProgresso(0);
      setI(n);
    },
    [total],
  );

  useEffect(() => {
    if (pausado || i >= total - 1) return;
    inicio.current = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const p = (acumulado.current + t - inicio.current) / DURACAO;
      if (p >= 1) {
        acumulado.current = 0;
        setProgresso(0);
        setI((x) => Math.min(total - 1, x + 1));
        return;
      }
      setProgresso(p);
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(raf);
      acumulado.current += performance.now() - inicio.current;
    };
  }, [i, pausado, total]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") ir(i + 1);
      else if (e.key === "ArrowLeft") ir(i - 1);
      else if (e.key === "Escape") router.push(voltar);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [i, ir, router, voltar]);

  async function compartilhar() {
    const texto = ehAno ? textoAnoParaCompartilhar(props.ano) : textoParaCompartilhar(props.r, props.nomeMes);
    try {
      if (navigator.share) await navigator.share({ title: `Meu ${nomeMes}`, text: texto });
      else {
        await navigator.clipboard.writeText(texto);
        toast({ mensagem: "Resumo copiado. É só colar onde quiser." });
      }
    } catch {
      /* cancelado */
    }
  }

  const final = i === total - 1;
  const tela = final ? null : telas[i];
  // Vai direto no <body>: fica por cima do cabeçalho e da barra inferior do app.
  const noNavegador = useSyncExternalStore(
    nadaAssinar,
    () => true,
    () => false,
  );
  if (!noNavegador) return null;

  return createPortal(
    <div
      data-tela-cheia
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Retrospectiva de ${nomeMes}`}
    >
      <div
        className="relative flex h-full w-full max-w-[460px] flex-col overflow-hidden sm:h-[min(860px,94vh)] sm:rounded-3xl"
        style={{ background: tela?.fundo ?? "linear-gradient(160deg,#3654e0,#121636)", transition: "background 500ms" }}
      >
        <div className="flex gap-1 px-3 pt-[calc(env(safe-area-inset-top)+12px)]" aria-hidden>
          {Array.from({ length: total }, (_, k) => (
            <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
              <span className="block h-full rounded-full bg-white" style={{ width: k < i ? "100%" : k === i ? `${(final ? 1 : progresso) * 100}%` : "0%" }} />
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between px-2 pt-1">
          <button type="button" onClick={() => setPausado((p) => !p)} className="grid size-11 place-items-center" aria-label={pausado ? "Continuar" : "Pausar"}>
            {pausado ? <Play className="size-5" /> : <Pause className="size-5" />}
          </button>
          <span className="text-[13px] text-white/70">
            {i + 1} de {total}
          </span>
          <button type="button" onClick={() => router.push(voltar)} className="grid size-11 place-items-center" aria-label="Fechar retrospectiva">
            <X className="size-6" />
          </button>
        </div>

        <div key={i} className="story-tela relative flex flex-1 flex-col justify-center gap-4 px-8 pb-16" aria-live="polite">
          {tela ? (
            tela.conteudo
          ) : (
            <>
              <p className="story-item text-[36px] leading-tight font-semibold">Fechou {nomeMes}!</p>
              <Texto>Quer mostrar para alguém? O resumo vai sem detalhes dos seus lançamentos.</Texto>
              <div className="story-item mt-4 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={compartilhar}
                  className="flex h-12 items-center justify-center gap-2 rounded-full bg-white font-medium text-black"
                >
                  <Share2 className="size-5" aria-hidden /> Compartilhar resumo
                </button>
                <button type="button" onClick={() => ir(0)} className="h-12 rounded-full border border-white/40 font-medium">
                  Ver de novo
                </button>
                <button type="button" onClick={() => router.push(voltar)} className="h-12 rounded-full font-medium text-white/80">
                  Voltar ao app
                </button>
              </div>
            </>
          )}
        </div>

        {!final && (
          <>
            {/* Toque à esquerda volta, à direita avança; segurar pausa */}
            <button
              type="button"
              className="absolute top-24 bottom-0 left-0 w-1/3"
              aria-label="Anterior"
              onClick={() => ir(i - 1)}
              onPointerDown={() => setPausado(true)}
              onPointerUp={() => setPausado(false)}
              onPointerLeave={() => setPausado(false)}
            >
              <ChevronLeft className="ml-2 hidden size-6 opacity-40 sm:block" aria-hidden />
            </button>
            <button
              type="button"
              className="absolute top-24 right-0 bottom-0 flex w-2/3 items-center justify-end"
              aria-label="Próximo"
              onClick={() => ir(i + 1)}
              onPointerDown={() => setPausado(true)}
              onPointerUp={() => setPausado(false)}
              onPointerLeave={() => setPausado(false)}
            >
              <ChevronRight className="mr-2 hidden size-6 opacity-40 sm:block" aria-hidden />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
