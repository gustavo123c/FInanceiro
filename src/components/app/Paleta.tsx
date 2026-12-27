"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  EyeOff,
  FileSpreadsheet,
  Mic,
  PiggyBank,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { buscarLancamentos, type ResultadoBusca } from "@/app/acoes-lancamentos";
import { normalizar } from "@/lib/financas/texto";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { categoriaDaLista } from "@/lib/financas/categorias";
import { lerEntreContas } from "@/lib/financas/entre-contas";
import { dizerQuando, intencaoDaBusca, type FraseLida } from "@/lib/financas/frase";
import { lerVarias } from "@/lib/financas/varias";
import { alternarPrivado } from "@/lib/preferencias";
import { ValorTransacao } from "@/components/ui/Valor";
import { useApp } from "./contexto";
import { useTelas } from "./telas";

interface Comando {
  id: string;
  rotulo: string;
  /** Outros jeitos de pedir a mesma coisa */
  outros?: string;
  /** Só aparece quando a pessoa procura: a lista inicial continua curta. */
  soBusca?: boolean;
  /** Segunda linha, com o que foi entendido do texto */
  detalhe?: string;
  grupo: string;
  Icone: LucideIcon;
  tecla?: string;
  executar: () => void;
}

/** Partes de Ajustes que se procura pelo nome, e não pela tela. */
const NOS_AJUSTES: [id: string, rotulo: string, outros: string][] = [
  ["metas", "Metas e limites", "orcamento"],
  ["recorrencias", "Contas fixas", "recorrencia assinatura todo mes"],
  ["categorias", "Categorias", "cor icone"],
  ["cartao", "Cartão de crédito", "fatura vencimento"],
  ["pix", "Chave Pix", "cobrar"],
  ["seguranca", "Senha e duas etapas", "trocar seguranca codigo"],
  ["aparencia", "Aparência", "tema escuro claro cor animacoes"],
  ["notificacoes", "Notificações", "aviso lembrete"],
  ["dados", "Exportar meus dados", "backup copia baixar"],
];

/** Já em Ajustes, o roteador não avisa a página que só o "#" mudou. */
function abrirAjuste(id: string, ir: (href: string) => void) {
  if (window.location.pathname === "/ajustes") window.location.hash = id;
  else ir(`/ajustes#${id}`);
}

const VERBO = { saida: "Lançar gasto", entrada: "Lançar entrada", transferencia: "Lançar transferência", investimento: "Lançar investimento" };

function resumoDaFrase(f: FraseLida, hoje: string): string {
  return [f.descricao, `${formatarBRL(f.valorCentavos)}${f.parcelas > 1 ? ` em ${f.parcelas}x` : ""}`, f.categoria, dizerQuando(f, hoje)]
    .filter(Boolean)
    .join(" · ");
}

/** Um campo só para tudo: busca, abre telas, lança ("uber 24,50") e pergunta ("quanto gastei?"). */
export function Paleta({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const router = useRouter();
  const { dados, podeEditar, abrirAdicionar, abrirAssistente, fazerPergunta } = useApp();
  const telas = useTelas();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [achados, setResultados] = useState<ResultadoBusca[]>([]);
  /** Para qual texto a última busca respondeu, e se deu certo: antes disso, "nada encontrado" seria mentira. */
  const [respondida, setRespondida] = useState<{ q: string; falhou: boolean } | null>(null);
  const procurando = q.trim().length >= 2 && respondida?.q !== q;
  const falhou = !procurando && q.trim().length >= 2 && !!respondida?.falhou;
  const resultados = q.trim().length >= 2 ? achados : [];

  // Limpa a busca a cada abertura (ajuste durante a renderização, sem efeito).
  const [estavaAberta, setEstavaAberta] = useState(aberta);
  if (estavaAberta !== aberta) {
    setEstavaAberta(aberta);
    if (aberta) {
      setQ("");
      setSel(0);
      setResultados([]);
      setRespondida(null);
    }
  }

  // Busca nas transações (todas as datas), com atraso curto para não disparar a cada tecla.
  useEffect(() => {
    if (q.trim().length < 2) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await buscarLancamentos(q).catch(() => null);
      if (!vivo) return;
      setResultados(r ?? []);
      setRespondida({ q, falhou: !r });
    }, 180);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]);

  const comandos: Comando[] = useMemo(() => {
    const lancar: Comando[] = [
      { id: "gasto", rotulo: "Adicionar gasto", grupo: "Ações", Icone: ArrowUpRight, tecla: "N", executar: () => abrirAdicionar({ tipo: "saida" }) },
      { id: "entrada", rotulo: "Adicionar entrada", grupo: "Ações", Icone: ArrowDownLeft, executar: () => abrirAdicionar({ tipo: "entrada" }) },
      {
        id: "transf",
        rotulo: "Adicionar transferência entre contas",
        grupo: "Ações",
        Icone: ArrowLeftRight,
        executar: () => abrirAdicionar({ tipo: "transferencia" }),
      },
      { id: "invest", rotulo: "Adicionar investimento", grupo: "Ações", Icone: PiggyBank, executar: () => abrirAdicionar({ tipo: "investimento" }) },
      { id: "importar", rotulo: "Importar planilha ou extrato", grupo: "Ações", Icone: FileSpreadsheet, executar: () => router.push("/adicionar/planilha") },
      { id: "falar", rotulo: "Falar um lançamento", grupo: "Ações", Icone: Mic, executar: () => abrirAdicionar({ tipo: "saida", voz: true }) },
    ];
    return [
      ...(podeEditar ? lancar : []),
      { id: "perguntar", rotulo: "Perguntar sobre meus gastos", grupo: "Ações", Icone: Sparkles, executar: () => abrirAssistente() },
      { id: "privado", rotulo: "Esconder ou mostrar valores", grupo: "Ações", Icone: EyeOff, tecla: "⇧H", executar: () => alternarPrivado() },
      ...telas
        .flatMap((g) => g.telas)
        .map((t) => ({ id: `tela-${t.chave}`, rotulo: `Ir para ${t.rotulo}`, grupo: "Páginas", Icone: t.Icone, executar: () => router.push(t.href) })),
      ...NOS_AJUSTES.map(([id, rotulo, outros]) => ({
        id: `ajuste-${id}`,
        rotulo,
        outros,
        grupo: "Ajustes",
        Icone: Settings,
        soBusca: true,
        executar: () => abrirAjuste(id, (href) => router.push(href)),
      })),
    ];
  }, [router, telas, podeEditar, abrirAdicionar, abrirAssistente]);

  const termo = normalizar(q);
  const hoje = hojeISO();
  const intencao = intencaoDaBusca(q, hoje, dados.regras);
  const achou = termo ? comandos.filter((c) => normalizar(`${c.rotulo} ${c.outros ?? ""}`).includes(termo)) : comandos.filter((c) => !c.soBusca);
  const lancarTexto = (rotulo: string, detalhe: string): Comando => ({
    id: "lancar-texto",
    rotulo,
    detalhe,
    grupo: "Fazer agora",
    Icone: Plus,
    executar: () => abrirAdicionar({ texto: q.trim() }),
  });
  const perguntarTexto: Comando = {
    id: "perguntar-texto",
    rotulo: "Perguntar",
    detalhe: q.trim(),
    grupo: "Fazer agora",
    Icone: Sparkles,
    executar: () => fazerPergunta(q.trim()),
  };
  const agora: Comando[] = [];
  if (intencao && "pergunta" in intencao) agora.push(perguntarTexto);
  else if (intencao && podeEditar) {
    const varias = lerVarias(q, "saida", hoje, dados.regras);
    const entreContas = lerEntreContas(q, dados.contas, dados.contas[0]?.id ?? null);
    const nomeDaConta = (id: string) => dados.contas.find((c) => c.id === id)?.nome;
    const nomesCats = dados.categorias.filter((c) => !c.arquivada).map((c) => c.nome);
    agora.push(
      varias
        ? lancarTexto(`Lançar os ${varias.length}`, varias.map((f) => `${f.descricao} ${formatarBRL(f.valorCentavos)}`).join(" · "))
        : entreContas
          ? lancarTexto(
              VERBO.transferencia,
              `${nomeDaConta(entreContas.de)} → ${nomeDaConta(entreContas.para)} · ${formatarBRL(intencao.lancar.valorCentavos)}`,
            )
          : lancarTexto(
              VERBO[intencao.lancar.tipo],
              resumoDaFrase({ ...intencao.lancar, categoria: categoriaDaLista(intencao.lancar.categoria, nomesCats) }, hoje),
            ),
    );
  } else if (termo.length > 2 && !achou.length && !resultados.length && !procurando && !falhou) agora.push(perguntarTexto);
  const filtrados = [...agora, ...achou];
  const itens: { chave: string; executar: () => void }[] = [
    ...filtrados.map((c) => ({ chave: c.id, executar: c.executar })),
    ...resultados.map((r) => ({
      chave: r.id,
      executar: () => router.push(`/transacoes?q=${encodeURIComponent(r.descricao)}${r.data ? `&mes=${r.data.slice(0, 7)}` : ""}`),
    })),
  ];
  const atual = Math.min(sel, Math.max(0, itens.length - 1));

  function executar(i: number) {
    const it = itens[i];
    if (!it) return;
    onFechar();
    it.executar();
  }

  let indice = -1;
  const grupos = [...new Set(filtrados.map((c) => c.grupo))];

  return (
    <Folha aberta={aberta} onFechar={onFechar} titulo="Buscar e comandos" lado="topo" semCabecalho>
      <div className="border-borda flex items-center gap-3 border-b px-4">
        <Search className="text-texto-3 size-5 shrink-0" aria-hidden />
        <input
          autoFocus
          data-foco
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, itens.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              executar(atual);
            }
          }}
          placeholder="Busque, lance ou pergunte"
          aria-label="Buscar, lançar ou perguntar"
          role="combobox"
          aria-expanded
          aria-controls="paleta-lista"
          aria-activedescendant={itens[atual] ? `paleta-${itens[atual].chave}` : undefined}
          className="placeholder:text-texto-3 h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
        />
        <kbd className="max-lg:hidden">Esc</kbd>
        <button type="button" onClick={onFechar} className="btn btn-fantasma btn-icone -mr-2 size-11 lg:hidden" aria-label="Fechar">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {!termo && (
        <p className="text-texto-2 border-borda border-b px-4 py-2.5 text-[13px]">
          {podeEditar && <>“uber 24,50 ontem” lança. </>}“quanto gastei com mercado?” responde.
        </p>
      )}
      <div id="paleta-lista" role="listbox" className="max-h-[56vh] overflow-y-auto p-2">
        {grupos.map((g) => (
          <div key={g} className="mb-1">
            <p className="text-texto-3 px-2.5 pt-2 pb-1 text-[12px] font-medium">{g}</p>
            {filtrados
              .filter((c) => c.grupo === g)
              .map((c) => {
                indice++;
                const i = indice;
                return (
                  <button
                    key={c.id}
                    id={`paleta-${c.id}`}
                    role="option"
                    aria-selected={atual === i}
                    data-ativo={atual === i}
                    onMouseMove={() => setSel(i)}
                    onClick={() => executar(i)}
                    className={`menu-item ${c.detalhe ? "min-h-12" : ""}`}
                  >
                    <c.Icone className="text-texto-2 size-4" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block">{c.rotulo}</span>
                      {c.detalhe && <span className="text-texto-2 block truncate text-[13px]">{c.detalhe}</span>}
                    </span>
                    {c.tecla && <kbd className="max-lg:hidden">{c.tecla}</kbd>}
                  </button>
                );
              })}
          </div>
        ))}
        {resultados.length > 0 && (
          <div>
            <p className="text-texto-3 px-2.5 pt-2 pb-1 text-[12px] font-medium">Transações</p>
            {resultados.map((r) => {
              indice++;
              const i = indice;
              return (
                <button
                  key={r.id}
                  id={`paleta-${r.id}`}
                  role="option"
                  aria-selected={atual === i}
                  data-ativo={atual === i}
                  onMouseMove={() => setSel(i)}
                  onClick={() => executar(i)}
                  className="menu-item min-h-11"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.descricao}</span>
                    <span className="text-texto-3 block text-[12px]">
                      {formatarData(r.data)}
                      {r.categoria ? ` · ${r.categoria}` : ""}
                    </span>
                  </span>
                  <ValorTransacao tipo={r.tipo} centavos={r.valorCentavos} className="text-[13px]" />
                </button>
              );
            })}
          </div>
        )}
        {falhou ? (
          <p role="status" className="text-texto-2 px-3 py-4 text-center text-sm">
            Não deu para buscar nos lançamentos. Veja sua conexão e tente de novo.
          </p>
        ) : (
          itens.length === 0 && (
            <p role="status" className="text-texto-3 px-3 py-8 text-center text-sm">
              {procurando ? "Procurando…" : `Nada encontrado para “${q}”.`}
            </p>
          )
        )}
      </div>
    </Folha>
  );
}

const ATALHOS: [string, string][] = [
  ["N", "Adicionar lançamento"],
  ["/", "Buscar nas transações"],
  ["Ctrl K", "Buscar e comandos"],
  ["←  →", "Mês anterior / próximo"],
  ["⇧H", "Esconder ou mostrar valores"],
  ["?", "Ver estes atalhos"],
  ["Esc", "Fechar janelas"],
];

export function AjudaAtalhos({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  return (
    <Folha aberta={aberta} onFechar={onFechar} titulo="Atalhos de teclado">
      <ul className="divide-borda divide-y px-5 pb-5 md:px-6">
        {ATALHOS.map(([tecla, texto]) => (
          <li key={tecla} className="flex items-center justify-between py-3 text-sm">
            <span className="text-texto-2">{texto}</span>
            <kbd className="min-w-8">{tecla}</kbd>
          </li>
        ))}
      </ul>
    </Folha>
  );
}
