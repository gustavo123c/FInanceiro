"use client";

import { useRef, useState } from "react";
import { Ban, Check, CheckCheck, Copy, Pencil, Repeat, Paperclip } from "lucide-react";
import { desfazerRecebimento, receberDaEspera } from "@/app/acoes-baixa";
import { Folha } from "@/components/ui/Folha";
import { CampoValor } from "@/components/app/CamposLancamento";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { TransacaoVista } from "@/lib/tipos-app";
import type { ModoCartao } from "@/lib/financas/tipos";
import { contaComoSaida } from "@/lib/financas/calculos";
import { agruparPorDia, efeitoNoSaldo } from "@/lib/financas/lista";
import { rotuloDiaLongo } from "@/lib/financas/periodo";
import { IconeCategoria } from "@/components/Icone";
import { ValorLiquido, ValorTransacao } from "@/components/ui/Valor";
import { Dia } from "@/components/ui/Dia";
import { useApp } from "@/components/app/contexto";
import { Avatar, IconePrioridade, SeloStatus } from "@/components/ui/Equipe";
import { formatarData, hojeISO, prazo, somarDias } from "@/lib/financas/datas";
import { semQueda } from "@/lib/acao-cliente";

const COR_TIPO: Record<string, string> = {
  entrada: "var(--entrada)",
  investimento: "var(--invest)",
  transferencia: "var(--texto-3)",
};

/**
 * "Na espera": ao tocar em Recebi (ou Paguei), uma janela pergunta quando e quanto.
 * Valor inteiro: o lançamento ganha a data e passa a contar nos totais.
 * Parte do valor: o recebido entra com a data escolhida e o resto continua na espera.
 * O aviso traz "Desfazer", que devolve tudo como estava.
 */
export function BotaoBaixa({ t }: { t: TransacaoVista }) {
  const { toast } = useApp();
  const [aberta, setAberta] = useState(false);
  const [data, setData] = useState("");
  const [valor, setValor] = useState(t.valorCentavos);
  const [salvando, setSalvando] = useState(false);
  const entrada = t.tipo === "entrada";
  const rotulo = entrada ? "Recebi" : t.tipo === "investimento" ? "Investi" : t.tipo === "transferencia" ? "Feito" : "Paguei";
  const verbo = entrada ? "recebeu" : t.tipo === "investimento" ? "investiu" : t.tipo === "transferencia" ? "transferiu" : "pagou";
  const hoje = hojeISO();
  const ontem = somarDias(hoje, -1);
  const parcial = valor > 0 && valor < t.valorCentavos;

  function abrir() {
    setData(hoje);
    setValor(t.valorCentavos);
    setAberta(true);
  }

  async function confirmar() {
    if (!data || valor <= 0 || valor > t.valorCentavos) return;
    setSalvando(true);
    const r = await semQueda(() => receberDaEspera(t.id, data, valor, t.valorCentavos));
    setSalvando(false);
    if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível salvar agora.", tipo: "erro" });
    setAberta(false);
    const quando = data === hoje ? "hoje" : data === ontem ? "ontem" : `em ${formatarData(data)}`;
    toast({
      mensagem: r.parcial
        ? `${formatarBRL(valor)} ${quando}. Faltam ${formatarBRL(t.valorCentavos - valor)} na espera.`
        : `${t.descricao}: ${entrada ? "recebido" : "feito"} ${quando}. Já conta nos totais.`,
      acao: {
        rotulo: "Desfazer",
        executar: async () => {
          const d = await semQueda(() => desfazerRecebimento(t.id, r.novoId, r.valorAntes));
          if (!d.ok) toast({ mensagem: d.erro, tipo: "erro" });
        },
      },
    });
  }

  return (
    <>
      <button type="button" onClick={abrir} className="btn btn-secundario btn-sm botao-baixa" aria-label={`${rotulo}: ${t.descricao}`}>
        <Check className="size-4" aria-hidden /> <span>{rotulo}</span>
      </button>
      {/* A janela fica dentro da linha no React: os toques nela não podem chegar aos gestos da linha. */}
      <div
        className="contents"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <Folha
          aberta={aberta}
          onFechar={() => setAberta(false)}
          titulo={entrada ? `Recebi${t.pessoa ? ` de ${t.pessoa}` : ""}` : rotulo}
          rodape={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secundario" onClick={() => setAberta(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primario"
                disabled={salvando || !data || valor <= 0 || valor > t.valorCentavos}
                onClick={() => void confirmar()}
              >
                {salvando ? "Salvando…" : parcial ? `Confirmar ${formatarBRL(valor)}` : "Confirmar"}
              </button>
            </div>
          }
        >
          <div className="space-y-5 px-5 pb-5 md:px-6">
            <p className="text-texto-2 text-[14px]">
              {t.descricao} · esperado <span className="valor text-texto">{formatarBRL(t.valorCentavos)}</span>
            </p>
            <div>
              <span className="rotulo">Quando você {verbo}?</span>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="chip" aria-pressed={data === hoje} onClick={() => setData(hoje)}>
                  Hoje
                </button>
                <button type="button" className="chip" aria-pressed={data === ontem} onClick={() => setData(ontem)}>
                  Ontem
                </button>
                <input
                  type="date"
                  aria-label="Outra data"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className="chip tabular cursor-pointer bg-transparent"
                  data-ativo={data !== hoje && data !== ontem}
                />
              </div>
            </div>
            <div>
              <CampoValor valor={valor} onValor={setValor} />
              <p className={`mt-2 text-[13px] ${valor > t.valorCentavos ? "text-perigo" : "text-texto-2"}`}>
                {valor > t.valorCentavos
                  ? `Maior que o esperado (${formatarBRL(t.valorCentavos)}).`
                  : parcial
                    ? `Só uma parte: ${formatarBRL(t.valorCentavos - valor)} continuam na espera.`
                    : `Valor inteiro. Se ${verbo} só uma parte, mude o valor: o resto continua na espera.`}
              </p>
            </div>
          </div>
        </Folha>
      </div>
    </>
  );
}

/** Quanto arrastar a linha para cancelar (esquerda) ou repetir hoje (direita). */
const LIMIAR_DESLIZE = 88;

function Linha({
  t,
  modo,
  selecao,
  deslizar: deslizarPedido,
  comConta,
}: {
  t: TransacaoVista;
  modo: ModoCartao;
  selecao?: { marcada: boolean; ativa: boolean; alternar: (id: string, intervalo: boolean) => void };
  deslizar?: boolean;
  comConta: boolean;
}) {
  const { abrirEdicao, cancelar, duplicar, destacado, podeEditar, membro, dados } = useApp();
  const responsavel = membro(t.responsavelId);
  const deslizar = deslizarPedido && podeEditar && t.status !== "cancelado";
  const emAberto = t.status !== "pago" && t.status !== "cancelado";
  const vencido = emAberto && !!t.vencimento && t.vencimento < hojeISO();
  const [dx, setDx] = useState(0);
  const [arrastando, setArrastando] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const passouDoPonto = useRef(false);
  const inicio = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  // Segurar a linha (toque longo) seleciona; o clique que vem logo depois é ignorado.
  const segurar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const segurou = useRef(false);
  const pararSegurar = () => {
    if (segurar.current) clearTimeout(segurar.current);
    segurar.current = null;
  };
  const cor = t.tipo === "saida" ? (t.categoriaCor ?? "var(--texto-3)") : COR_TIPO[t.tipo];
  const faturaIgnorada = t.tipo === "saida" && !contaComoSaida(t, modo);
  const meta = [
    t.tipo === "saida"
      ? (t.categoria ?? "Sem categoria")
      : t.tipo === "entrada"
        ? (t.categoria ?? "Entrada")
        : t.tipo === "investimento"
          ? "Investimento"
          : "Transferência",
    t.pessoa,
    t.empreendimento,
    t.centroCusto,
    t.hora,
    comConta && t.contaNome,
  ].filter(Boolean);

  const toque =
    deslizar || selecao
      ? {
          onTouchStart: (e: React.TouchEvent) => {
            inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, horizontal: null };
            segurou.current = false;
            if (selecao) {
              pararSegurar();
              segurar.current = setTimeout(() => {
                segurou.current = true;
                selecao.alternar(t.id, false);
                navigator.vibrate?.(12);
              }, 450);
            }
          },
          onTouchMove: (e: React.TouchEvent) => {
            const s = inicio.current;
            if (!s) return;
            const mx = e.touches[0].clientX - s.x;
            const my = e.touches[0].clientY - s.y;
            if (Math.abs(mx) > 8 || Math.abs(my) > 8) pararSegurar();
            if (!deslizar || selecao?.ativa) return;
            if (s.horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.horizontal = Math.abs(mx) > Math.abs(my);
            if (!s.horizontal) return;
            // Passou do limite: segue o dedo com resistência, como um elástico.
            const v = Math.abs(mx) <= 140 ? mx : Math.sign(mx) * (140 + (Math.abs(mx) - 140) * 0.25);
            const passou = Math.abs(v) >= LIMIAR_DESLIZE;
            if (passou !== passouDoPonto.current) {
              passouDoPonto.current = passou;
              if (passou) navigator.vibrate?.(8);
            }
            setArrastando(true);
            setDx(v);
          },
          onTouchEnd: () => {
            pararSegurar();
            setArrastando(false);
            passouDoPonto.current = false;
            inicio.current = null;
            if (dx <= -LIMIAR_DESLIZE) {
              // A linha sai pela esquerda e some; o aviso traz "Desfazer".
              setSaindo(true);
              setDx(-window.innerWidth);
              setTimeout(() => void cancelar([t.id]), 220);
              return;
            }
            if (dx >= LIMIAR_DESLIZE) void duplicar(t.id);
            setDx(0);
          },
          onTouchCancel: () => {
            pararSegurar();
            setArrastando(false);
            passouDoPonto.current = false;
            setDx(0);
            inicio.current = null;
          },
          onContextMenu: (e: React.MouseEvent) => {
            // Evita o menu do navegador ao segurar a linha no celular.
            if (selecao && window.matchMedia("(hover: none)").matches) e.preventDefault();
          },
        }
      : {};

  function aoTocar() {
    if (segurou.current) {
      segurou.current = false;
      return;
    }
    // No celular, com a seleção ligada, tocar marca ou desmarca em vez de abrir a edição.
    if (selecao?.ativa && window.matchMedia("(hover: none)").matches) selecao.alternar(t.id, false);
    else abrirEdicao(t);
  }

  return (
    <li className={`border-borda relative overflow-hidden border-t ${saindo ? "linha-saindo" : ""}`}>
      {deslizar && dx !== 0 && (
        <div
          aria-hidden
          className={`absolute inset-0 flex items-center px-5 text-sm font-medium ${dx > 0 ? "text-marca justify-start" : "text-perigo justify-end"}`}
          style={{
            background: dx > 0 ? "var(--marca-suave)" : "var(--perigo-suave)",
            opacity: Math.min(1, Math.abs(dx) / 40),
          }}
        >
          <span
            className="flex items-center gap-2 transition-transform duration-200"
            style={{ transform: Math.abs(dx) >= LIMIAR_DESLIZE ? "scale(1.12)" : "scale(1)", transitionTimingFunction: "var(--ease-saida)" }}
          >
            {dx > 0 ? (
              <>
                <Repeat className="size-4" /> Repetir hoje
              </>
            ) : (
              <>
                Cancelar <Ban className="size-4" />
              </>
            )}
          </span>
        </div>
      )}
      <div
        {...toque}
        style={
          dx || !arrastando
            ? {
                transform: dx ? `translateX(${dx}px)` : undefined,
                transition: arrastando ? "none" : "transform 380ms var(--ease-saida), background-color 150ms",
              }
            : undefined
        }
        className={`linha bg-fundo hover:bg-superficie-2 toque relative flex items-center gap-3 px-1 transition-[background-color] duration-150 md:px-2 ${
          destacado === t.id ? "recem-criado" : ""
        } ${selecao?.marcada ? "bg-marca-suave hover:bg-marca-suave" : ""}`}
      >
        {selecao && (
          <input
            type="checkbox"
            checked={selecao.marcada}
            onChange={() => {}}
            onClick={(e) => selecao.alternar(t.id, e.shiftKey)}
            aria-label={`Selecionar ${t.descricao}`}
            className={`size-5 shrink-0 cursor-pointer accent-[var(--marca)] md:size-4 ${selecao.ativa ? "" : "max-md:hidden"}`}
          />
        )}
        <button
          type="button"
          onClick={aoTocar}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left md:min-h-0"
          style={{ paddingBlock: "var(--linha-py)" }}
        >
          <span
            className="grid size-9 shrink-0 place-items-center rounded-[10px] md:size-8 md:rounded-lg"
            style={{ background: `color-mix(in srgb, ${cor} 16%, transparent)`, color: cor }}
          >
            <IconeCategoria nome={t.categoriaIcone} tipo={t.tipo} className="size-5 md:size-[17px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium md:text-[14px]">{t.descricao}</span>
            <span className="text-texto-3 block truncate text-[12px]">
              {t.anexos > 0 && (
                <span title={t.anexos === 1 ? "1 anexo" : `${t.anexos} anexos`}>
                  <Paperclip className="-mt-0.5 mr-0.5 inline size-3" aria-hidden />
                  {t.anexos}
                  <span className="sr-only">{t.anexos === 1 ? " anexo" : " anexos"}</span> ·{" "}
                </span>
              )}
              {meta.join(" · ")}
              {faturaIgnorada && " · não entra no total (modo por compra)"}
            </span>
          </span>
          {/* Fluxo de equipe: só aparece o que pede atenção (status em aberto, prioridade alta, vencimento) */}
          <span className="hidden shrink-0 items-center gap-2.5 md:flex">
            {(t.prioridade === "alta" || t.prioridade === "urgente") && emAberto && <IconePrioridade prioridade={t.prioridade} />}
            {emAberto && t.vencimento && (
              <span className={`valor text-[12px] ${vencido ? "text-perigo" : "text-texto-3"}`} title={vencido ? "Vencido" : "Vencimento"}>
                {vencido ? "venceu " : "vence "}
                {prazo(t.vencimento, hojeISO())}
              </span>
            )}
            {t.status !== "pago" && <SeloStatus status={t.status} />}
            {t.conferido && (
              <span title="Conferido">
                <CheckCheck className="text-entrada size-4" aria-hidden />
                <span className="sr-only">Conferido</span>
              </span>
            )}
            {dados.equipe.length > 1 && <Avatar membro={responsavel} tamanho={22} titulo={responsavel ? `Responsável: ${responsavel.nome}` : undefined} />}
          </span>
          <ValorTransacao
            tipo={t.tipo}
            centavos={t.valorCentavos}
            className={`text-[15px] md:text-[14px] ${faturaIgnorada ? "line-through opacity-60" : ""}`}
          />
        </button>
        {podeEditar && t.data === null && <BotaoBaixa t={t} />}
        {podeEditar && (
          <div className={`linha-acoes hidden shrink-0 items-center md:flex ${t.data === null ? "" : "linha-acoes-sobre"}`}>
            <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label="Editar" data-dica="Editar" onClick={() => abrirEdicao(t)}>
              <Pencil className="size-4" />
            </button>
            <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label="Duplicar" data-dica="Duplicar" onClick={() => void duplicar(t.id)}>
              <Copy className="size-4" />
            </button>
            <button
              type="button"
              className="btn btn-fantasma btn-icone hover:text-perigo size-8"
              aria-label="Cancelar lançamento"
              data-dica="Cancelar lançamento"
              disabled={t.status === "cancelado"}
              onClick={() => void cancelar([t.id])}
            >
              <Ban className="size-4" />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/** Lista por dia, com o dia na margem. Ele fica à vista enquanto os lançamentos daquele dia passam. */
export function ListaTransacoes({
  transacoes,
  hoje,
  modo,
  selecionadas,
  alternar,
  deslizar,
}: {
  transacoes: TransacaoVista[];
  hoje: string;
  modo: ModoCartao;
  selecionadas?: Set<string>;
  alternar?: (id: string, intervalo: boolean) => void;
  deslizar?: boolean;
}) {
  const grupos = agruparPorDia(transacoes);
  // A mesma conta em todas as linhas não diz nada: só aparece quando há mais de uma na lista.
  const comConta = new Set(transacoes.map((t) => t.contaNome)).size > 1;
  const comMes = new Set(grupos.map((g) => g.dia?.slice(0, 7)).filter(Boolean)).size > 1;
  return (
    <div className="border-borda-forte border-b">
      {grupos.map((g) => {
        const liquido = g.itens.reduce((s, t) => s + efeitoNoSaldo(t, modo), 0);
        const rotulo = rotuloDiaLongo(g.dia, hoje);
        return (
          <section
            key={g.dia ?? "sem-data"}
            aria-label={rotulo}
            className="border-borda-forte grid grid-cols-[38px_minmax(0,1fr)] border-t md:grid-cols-[116px_minmax(0,1fr)]"
          >
            <header>
              <div className="sticky top-[var(--topo-lista,8.25rem)] pt-3 md:pl-2 lg:top-[var(--topo-lista,11rem)]">
                <Dia dia={g.dia} hoje={hoje} comMes={comMes} />
                <h3 className="sr-only">{rotulo}</h3>
                {!g.dia ? (
                  <span className="text-texto-3 mt-2 block text-[12px] max-md:sr-only">fora dos totais</span>
                ) : (
                  g.itens.length > 1 && <ValorLiquido centavos={liquido} className="mt-2 block text-[12px] max-md:hidden" />
                )}
              </div>
            </header>
            <ul className="min-w-0 [&>li:first-child]:border-t-0">
              {g.itens.map((t) => (
                <Linha
                  key={t.id}
                  t={t}
                  modo={modo}
                  deslizar={deslizar}
                  comConta={comConta}
                  selecao={selecionadas && alternar ? { marcada: selecionadas.has(t.id), ativa: selecionadas.size > 0, alternar } : undefined}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
