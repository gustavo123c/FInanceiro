"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  BookUser,
  CalendarClock,
  EyeOff,
  FileSpreadsheet,
  Home,
  Landmark,
  Link2,
  ListChecks,
  Mic,
  Sparkles,
  List,
  PiggyBank,
  Search,
  Settings,
  type LucideIcon,
  FileBarChart,
  FileText,
  Gauge,
} from "lucide-react";
import { Folha } from "@/components/ui/Folha";
import { buscarLancamentos, type ResultadoBusca } from "@/app/acoes";
import { normalizar } from "@/lib/financas/texto";
import { formatarData } from "@/lib/financas/datas";
import { alternarPrivado } from "@/lib/preferencias";
import { ValorTransacao } from "@/components/ui/Valor";
import { useApp } from "./contexto";
import { useMes } from "./navegacao";

interface Comando {
  id: string;
  rotulo: string;
  grupo: string;
  Icone: LucideIcon;
  tecla?: string;
  executar: () => void;
}

export function Paleta({ aberta, onFechar }: { aberta: boolean; onFechar: () => void }) {
  const router = useRouter();
  const { dados, abrirAdicionar, abrirAssistente } = useApp();
  const { link } = useMes();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [achados, setResultados] = useState<ResultadoBusca[]>([]);
  const resultados = q.trim().length >= 2 ? achados : [];

  // Limpa a busca a cada abertura (ajuste durante a renderização, sem efeito).
  const [estavaAberta, setEstavaAberta] = useState(aberta);
  if (estavaAberta !== aberta) {
    setEstavaAberta(aberta);
    if (aberta) {
      setQ("");
      setSel(0);
      setResultados([]);
    }
  }

  // Busca nas transações (todas as datas), com atraso curto para não disparar a cada tecla.
  useEffect(() => {
    if (q.trim().length < 2) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await buscarLancamentos(q);
      if (vivo) setResultados(r);
    }, 180);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]);

  const comandos: Comando[] = useMemo(() => {
    const ir = (href: string) => () => router.push(link(href));
    return [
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
      { id: "falar", rotulo: "Falar um lançamento", grupo: "Ações", Icone: Mic, executar: () => abrirAdicionar({ tipo: "saida", voz: true }) },
      { id: "perguntar", rotulo: "Perguntar sobre meus gastos", grupo: "Ações", Icone: Sparkles, executar: () => abrirAssistente() },
      { id: "importar", rotulo: "Importar planilha ou extrato", grupo: "Ações", Icone: FileSpreadsheet, executar: () => router.push("/adicionar/planilha") },
      { id: "privado", rotulo: "Esconder ou mostrar valores", grupo: "Ações", Icone: EyeOff, tecla: "⇧H", executar: () => alternarPrivado() },
      { id: "inicio", rotulo: "Ir para Início", grupo: "Páginas", Icone: Home, executar: ir("/") },
      { id: "transacoes", rotulo: "Ir para Transações", grupo: "Páginas", Icone: List, executar: ir("/transacoes") },
      { id: "resumo", rotulo: "Ir para Resumo do mês", grupo: "Páginas", Icone: BarChart3, executar: ir("/resumo") },
      { id: "painel", rotulo: "Ir para Painel executivo", grupo: "Páginas", Icone: Gauge, executar: ir("/painel") },
      { id: "relatorios", rotulo: "Ir para Relatórios", grupo: "Páginas", Icone: FileBarChart, executar: ir("/relatorios") },
      { id: "vencimentos", rotulo: "Ir para A pagar e a receber", grupo: "Páginas", Icone: CalendarClock, executar: ir("/vencimentos") },
      { id: "cadastros", rotulo: "Ir para Cadastros (clientes, fornecedores e titulares)", grupo: "Páginas", Icone: BookUser, executar: ir("/cadastros") },
      { id: "conciliacao", rotulo: "Ir para Conciliação", grupo: "Páginas", Icone: ListChecks, executar: ir("/conciliacao") },
      ...(dados.bancos ? [{ id: "bancos", rotulo: "Ir para Bancos", grupo: "Páginas", Icone: Link2, executar: ir("/bancos") }] : []),
      { id: "contas", rotulo: "Ir para Contas", grupo: "Páginas", Icone: Landmark, executar: ir("/contas") },
      { id: "documentos", rotulo: "Ir para Documentos", grupo: "Páginas", Icone: FileText, executar: ir("/documentos") },
      { id: "ajustes", rotulo: "Ir para Ajustes", grupo: "Páginas", Icone: Settings, executar: () => router.push("/ajustes") },
    ];
  }, [router, link, abrirAdicionar, abrirAssistente, dados.bancos]);

  const termo = normalizar(q);
  const filtrados = termo ? comandos.filter((c) => normalizar(c.rotulo).includes(termo)) : comandos;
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
          placeholder="Buscar transações ou digitar um comando…"
          aria-label="Buscar"
          role="combobox"
          aria-expanded
          aria-controls="paleta-lista"
          aria-activedescendant={itens[atual] ? `paleta-${itens[atual].chave}` : undefined}
          className="placeholder:text-texto-3 h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
        />
        <kbd>Esc</kbd>
      </div>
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
                    className="menu-item"
                  >
                    <c.Icone className="text-texto-2 size-4" aria-hidden />
                    <span className="flex-1">{c.rotulo}</span>
                    {c.tecla && <kbd>{c.tecla}</kbd>}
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
        {itens.length === 0 && <p className="text-texto-3 px-3 py-8 text-center text-sm">Nada encontrado para “{q}”.</p>}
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
