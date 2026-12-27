"use client";

import { Ban, Building2, CheckCheck, CircleDot, CreditCard, Download, Layers, Tag, UserRound, X } from "lucide-react";
import { atualizarFluxo } from "@/app/acoes-fluxo";
import { alterarCategoriaEmMassa, mudarFormaEmMassa } from "@/app/acoes-lancamentos";
import { useApp } from "@/components/app/contexto";
import { semQueda } from "@/lib/acao-cliente";
import { PRIORIDADE, STATUS } from "@/lib/atividade";
import { baixar, paraXLSX } from "@/lib/exportar";
import { FORMAS_PAGAMENTO, type FormaPagamento } from "@/lib/financas/tipos";
import { NINGUEM } from "@/lib/financas/lista";
import { NENHUM } from "@/lib/financas/recorte";
import type { Agrupador, Prioridade, StatusLancamento, TransacaoVista } from "@/lib/tipos-app";

type Opcoes = { valor: string; rotulo: string }[];

/** Barra que aparece ao marcar lançamentos: muda todos de uma vez. */
export function AcoesEmMassa({
  ids: sel,
  selecionadas,
  opcoes,
  onLimpar,
}: {
  ids: ReadonlySet<string>;
  /** Os marcados que estão na lista filtrada. */
  selecionadas: TransacaoVista[];
  opcoes: { status: Opcoes; prioridade: Opcoes; responsavel: Opcoes; empreendimento: Opcoes; centro: Opcoes };
  onLimpar: () => void;
}) {
  const { dados, toast, cancelar, podeEditar } = useApp();
  // Nas ações em massa não dá para escolher um arquivado.
  const ativos = (l: Agrupador[]) => new Set([NENHUM, ...l.filter((x) => !x.arquivado).map((x) => x.id)]);

  async function mudarFluxo(mudanca: Parameters<typeof atualizarFluxo>[1], mensagem: string) {
    const ids = [...sel];
    const r = await semQueda(() => atualizarFluxo(ids, mudanca));
    if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
    onLimpar();
    toast({ mensagem: `${mensagem} · ${r.alterados} ${r.alterados === 1 ? "lançamento" : "lançamentos"}` });
  }

  async function mudarForma(forma: FormaPagamento) {
    const r = await semQueda(() => mudarFormaEmMassa([...sel], forma));
    if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
    onLimpar();
    toast({ mensagem: `Forma de pagamento: ${FORMAS_PAGAMENTO[forma]} · ${r.alteradas} ${r.alteradas === 1 ? "lançamento" : "lançamentos"}` });
  }

  return (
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
              opcoes={opcoes.status}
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
              rotulo="Forma de pagamento"
              Icone={CreditCard}
              opcoes={Object.entries(FORMAS_PAGAMENTO).map(([valor, rotulo]) => ({ valor, rotulo }))}
              onEscolher={(v) => mudarForma(v as FormaPagamento)}
            />
            <SeletorMassa
              rotulo="Responsável"
              Icone={UserRound}
              opcoes={opcoes.responsavel}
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
              opcoes={opcoes.prioridade}
              esconderNoCelular
              onEscolher={(v) => mudarFluxo({ prioridade: v as Prioridade }, `Prioridade: ${PRIORIDADE[v as Prioridade].rotulo}`)}
            />
            {opcoes.empreendimento.length > 0 && (
              <SeletorMassa
                rotulo="Empreendimento"
                Icone={Building2}
                opcoes={opcoes.empreendimento.filter((o) => ativos(dados.empreendimentos).has(o.valor))}
                onEscolher={(v) =>
                  mudarFluxo(
                    { empreendimentoId: v === NENHUM ? null : v },
                    v === NENHUM ? "Empreendimento removido" : (dados.empreendimentos.find((x) => x.id === v)?.nome ?? "Empreendimento"),
                  )
                }
              />
            )}
            {opcoes.centro.length > 0 && (
              <SeletorMassa
                rotulo="Centro de custo"
                Icone={Layers}
                opcoes={opcoes.centro.filter((o) => ativos(dados.centrosCusto).has(o.valor))}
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
                onLimpar();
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
        <button type="button" className="btn btn-fantasma btn-sm" onClick={async () => baixar(`lancamentos-selecionados.xlsx`, await paraXLSX(selecionadas))}>
          <Download className="size-4" aria-hidden /> <span className="hidden sm:inline">Exportar</span>
        </button>
        {podeEditar && (
          <button
            type="button"
            className="btn btn-fantasma btn-sm text-perigo"
            onClick={async () => {
              const ids = [...sel];
              onLimpar();
              await cancelar(ids);
            }}
          >
            <Ban className="size-4" aria-hidden /> <span className="hidden sm:inline">Cancelar</span>
          </button>
        )}
        <button type="button" className="btn btn-fantasma btn-icone size-8" aria-label="Limpar seleção" onClick={onLimpar}>
          <X className="size-4" />
        </button>
      </div>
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
