"use client";

import { limparPaginasOffline } from "@/lib/fila-offline";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookUser,
  CalendarClock,
  Check,
  ChevronsUpDown,
  CircleDashed,
  Eye,
  Hourglass,
  EyeOff,
  FileBarChart,
  FileText,
  Gauge,
  Home,
  Inbox,
  Keyboard,
  Landmark,
  Link2,
  List,
  ListChecks,
  LogOut,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
  UserRoundCheck,
  Users,
} from "lucide-react";
import { sair } from "@/app/acoes";
import { criarEmpresa, trocarEmpresa } from "@/app/acoes-equipe";
import { alternarPrivado, assinarPreferencias, privadoAtivo } from "@/lib/preferencias";
import { PAPEIS } from "@/lib/atividade";
import { Avatar, PilhaAvatares } from "@/components/ui/Equipe";
import { LogoEmpresa, SimboloSaldo } from "@/components/ui/Marca";
import { useDestino } from "./NavegacaoFluida";
import { ItemAnimacoes } from "./ItemAnimacoes";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import { useApp } from "./contexto";
import { SeletorMes } from "./Header";
import { useMes } from "./navegacao";
import { semQueda } from "@/lib/acao-cliente";

function useFora(ref: React.RefObject<HTMLElement | null>, aberto: boolean, fechar: () => void) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fechar();
    const k = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("mousedown", f);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", f);
      document.removeEventListener("keydown", k);
    };
  }, [aberto, fechar, ref]);
}

/** Troca de empresa (workspace), como no Linear/Vercel. */
function SeletorEmpresa() {
  const { dados, toast } = useApp();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [pendente, iniciar] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));

  const trocar = (id: string) =>
    iniciar(async () => {
      const r = await semQueda(() => trocarEmpresa(id));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      setAberto(false);
      router.push("/");
      router.refresh();
    });

  const criar = () =>
    iniciar(async () => {
      const r = await semQueda(() => criarEmpresa(nome));
      if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
      toast({ mensagem: `Empresa “${nome.trim()}” criada` });
      setAberto(false);
      setCriando(false);
      setNome("");
      router.push("/");
      router.refresh();
    });

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        className="hover:bg-superficie-2 flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors"
      >
        <LogoEmpresa nome={dados.empresa.nome} logoUrl={dados.empresa.logo_url} tamanho={28} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] leading-tight font-semibold">{dados.empresa.nome}</span>
          <span className="text-texto-3 block text-[11.5px] leading-tight">
            {PAPEIS[dados.papel].rotulo} · {dados.equipe.length} {dados.equipe.length === 1 ? "pessoa" : "pessoas"}
          </span>
        </span>
        <ChevronsUpDown className="text-texto-3 size-4" aria-hidden />
      </button>
      {aberto && (
        <div role="menu" className="menu top-12 left-0 w-[264px]">
          <p className="sobrelinha px-2.5 pt-1.5 pb-1">Empresas</p>
          {dados.empresas.map((e) => (
            <button
              key={e.id}
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={pendente}
              onClick={() => e.id !== dados.empresa.id && trocar(e.id)}
            >
              <LogoEmpresa nome={e.nome} tamanho={20} />
              <span className="flex-1 truncate">{e.nome}</span>
              {e.id === dados.empresa.id ? (
                <Check className="size-4" aria-label="atual" />
              ) : (
                <span className="text-texto-3 text-[11.5px]">{PAPEIS[e.papel].rotulo}</span>
              )}
            </button>
          ))}
          <div className="bg-borda my-1 h-px" />
          {criando ? (
            <form
              className="flex gap-1.5 p-1"
              onSubmit={(e) => {
                e.preventDefault();
                criar();
              }}
            >
              <input
                autoFocus
                className="campo h-8 text-[13px]"
                placeholder="Nome da empresa"
                aria-label="Nome da empresa"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                maxLength={80}
              />
              <button className="btn btn-primario btn-sm" disabled={pendente || !nome.trim()}>
                Criar
              </button>
            </form>
          ) : (
            <button type="button" role="menuitem" className="menu-item text-texto-2" onClick={() => setCriando(true)}>
              <Plus className="size-4" /> Nova empresa
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ItemNav({ href, rotulo, Icone, ativo, contagem }: { href: string; rotulo: string; Icone: typeof Home; ativo: boolean; contagem?: number }) {
  return (
    <Link href={href} aria-current={ativo ? "page" : undefined} data-alvo-ativo={ativo} className="nav-item">
      <Icone className="size-4 shrink-0" aria-hidden strokeWidth={1.9} />
      <span className="flex-1 truncate">{rotulo}</span>
      {!!contagem && <span className="valor text-texto-3 text-[11.5px]">{contagem}</span>}
    </Link>
  );
}

function CartaoUsuario({ onAtalhos }: { onAtalhos: () => void }) {
  const { dados, membro } = useApp();
  const [aberto, setAberto] = useState(false);
  const privado = useSyncExternalStore(assinarPreferencias, privadoAtivo, () => false);
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));
  const eu = membro(dados.perfil.id) ?? { id: dados.perfil.id, nome: dados.perfil.nome || "Você" };

  return (
    <div ref={ref} className="relative">
      {aberto && (
        <div role="menu" className="menu bottom-12 left-0 w-[240px]">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium">{eu.nome}</p>
            {dados.email && <p className="text-texto-3 truncate text-[12px]">{dados.email.replace("@meusgastos.local", "")}</p>}
          </div>
          <div className="bg-borda my-1 h-px" />
          <button type="button" role="menuitem" className="menu-item" onClick={() => alternarPrivado()}>
            {privado ? <Eye className="text-texto-2 size-4" /> : <EyeOff className="text-texto-2 size-4" />}
            <span className="flex-1">{privado ? "Mostrar valores" : "Esconder valores"}</span>
            <kbd>⇧H</kbd>
          </button>
          <ItemAnimacoes />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setAberto(false);
              onAtalhos();
            }}
          >
            <Keyboard className="text-texto-2 size-4" />
            <span className="flex-1">Atalhos de teclado</span>
            <kbd>?</kbd>
          </button>
          <Link href="/ajustes#conta" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <Settings className="text-texto-2 size-4" /> Minha conta
          </Link>
          <div className="bg-borda my-1 h-px" />
          <form action={sair} onSubmit={() => void limparPaginasOffline()}>
            <button type="submit" role="menuitem" className="menu-item">
              <LogOut className="text-texto-2 size-4" /> Sair
            </button>
          </form>
        </div>
      )}
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        className="hover:bg-superficie-2 flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left"
      >
        <Avatar membro={eu} tamanho={26} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-tight font-medium">{eu.nome}</span>
          <span className="text-texto-3 block text-[11.5px] leading-tight">{PAPEIS[dados.papel].rotulo}</span>
        </span>
        <ChevronsUpDown className="text-texto-3 size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Navegação lateral do computador (lg+). No celular/tablet ficam o Header e a BarraInferior. */
export function Lateral({ onAtalhos, contagens }: { onAtalhos: () => void; contagens: { revisao: number; meus: number; espera: number } }) {
  // A marca corre para o item na hora do clique, antes de a tela chegar.
  const destino = useDestino();
  const caminhoAtual = usePathname();
  const paramsAtuais = useSearchParams();
  const caminho = destino ? destino.split("?")[0] : caminhoAtual;
  const params = destino ? new URLSearchParams(destino.split("?")[1]) : paramsAtuais;
  const { link } = useMes();
  const { dados, abrirCompartilhar } = useApp();
  const fila = caminho.startsWith("/transacoes") ? params.get("fila") : null;
  const comFila = (f: string) => {
    const base = link("/transacoes");
    return `${base}${base.includes("?") ? "&" : "?"}fila=${f}`;
  };

  const { caixa, indicador } = useIndicadorDeslizante<HTMLElement>(`${caminho}?${fila ?? ""}`, true);

  return (
    <aside className="border-borda fundo-lateral fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r lg:flex">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <span className="logo-marca size-7 rounded-[7px]">
          <SimboloSaldo className="size-4" />
        </span>
        <span className="text-[17px] font-semibold tracking-[-0.04em]">Saldo</span>
      </div>
      <div className="px-2.5 pb-2">
        <SeletorEmpresa />
      </div>

      <nav ref={caixa} aria-label="Principal" className="relative flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
        <span ref={indicador} className="nav-marca indicador-deslizante pointer-events-none absolute top-0 left-0 opacity-0" aria-hidden />
        <div className="space-y-0.5">
          <ItemNav href={link("/")} rotulo="Visão geral" Icone={Home} ativo={caminho === "/"} />
          <ItemNav href={link("/transacoes")} rotulo="Lançamentos" Icone={List} ativo={caminho.startsWith("/transacoes") && !fila} />
          <ItemNav href={link("/resumo")} rotulo="Resumo do mês" Icone={BarChart3} ativo={caminho.startsWith("/resumo")} />
        </div>

        <div className="space-y-0.5">
          <p className="sobrelinha px-2.5 pb-1">Financeiro</p>
          <ItemNav href={link("/painel")} rotulo="Painel executivo" Icone={Gauge} ativo={caminho.startsWith("/painel")} />
          <ItemNav href={link("/relatorios")} rotulo="Relatórios" Icone={FileBarChart} ativo={caminho.startsWith("/relatorios")} />
          <ItemNav
            href={link("/vencimentos")}
            rotulo="A pagar e a receber"
            Icone={CalendarClock}
            ativo={caminho.startsWith("/vencimentos")}
            contagem={dados.contagens.vencidos}
          />
          <ItemNav href="/conciliacao" rotulo="Conciliação" Icone={ListChecks} ativo={caminho.startsWith("/conciliacao")} />
          {dados.bancos && <ItemNav href="/bancos" rotulo="Bancos" Icone={Link2} ativo={caminho.startsWith("/bancos")} />}
          <ItemNav href={link("/contas")} rotulo="Contas" Icone={Landmark} ativo={caminho.startsWith("/contas")} />
          <ItemNav href={link("/documentos")} rotulo="Documentos" Icone={FileText} ativo={caminho.startsWith("/documentos")} />
          <ItemNav href="/cadastros" rotulo="Cadastros" Icone={BookUser} ativo={caminho.startsWith("/cadastros")} />
        </div>

        <div className="space-y-0.5">
          <p className="sobrelinha px-2.5 pb-1">Fluxo de trabalho</p>
          <ItemNav href={comFila("espera")} rotulo="Na espera" Icone={Hourglass} ativo={fila === "espera"} contagem={contagens.espera} />
          <ItemNav href={comFila("revisao")} rotulo="Aguardando aprovação" Icone={Inbox} ativo={fila === "revisao"} contagem={contagens.revisao} />
          <ItemNav href={comFila("meus")} rotulo="Atribuídos a mim" Icone={UserRoundCheck} ativo={fila === "meus"} contagem={contagens.meus} />
          <ItemNav href={comFila("abertos")} rotulo="Todos em aberto" Icone={CircleDashed} ativo={fila === "abertos"} />
        </div>

        <div className="space-y-0.5">
          <p className="sobrelinha px-2.5 pb-1">Empresa</p>
          <button type="button" onClick={abrirCompartilhar} className="nav-item w-full">
            <Users className="size-4 shrink-0" aria-hidden strokeWidth={1.9} />
            <span className="flex-1 text-left">Equipe e acesso</span>
            <PilhaAvatares membros={dados.equipe} max={3} tamanho={18} />
          </button>
          {dados.papel === "admin" && <ItemNav href="/atividade" rotulo="Auditoria" Icone={Activity} ativo={caminho.startsWith("/atividade")} />}
          <ItemNav href={link("/ajustes")} rotulo="Ajustes" Icone={Settings} ativo={caminho.startsWith("/ajustes")} />
        </div>
      </nav>

      <div className="border-borda border-t p-2.5">
        <CartaoUsuario onAtalhos={onAtalhos} />
      </div>
    </aside>
  );
}

const TITULOS: [string, string][] = [
  ["/transacoes", "Lançamentos"],
  ["/resumo", "Resumo do mês"],
  ["/vencimentos", "A pagar e a receber"],
  ["/painel", "Painel executivo"],
  ["/relatorios", "Relatórios"],
  ["/cadastros", "Cadastros"],
  ["/conciliacao", "Conciliação"],
  ["/bancos", "Bancos"],
  ["/contas", "Contas"],
  ["/documentos", "Documentos"],
  ["/ajustes", "Ajustes"],
  ["/atividade", "Auditoria"],
  ["/adicionar", "Importar planilha"],
];

/** Barra superior do computador: contexto da página, período, busca, equipe e ação principal. */
export function BarraTopo({ onBuscar }: { onBuscar: () => void }) {
  const caminho = usePathname();
  const { dados, abrirAdicionar, abrirCompartilhar, abrirAssistente, podeEditar } = useApp();
  const titulo = TITULOS.find(([p]) => caminho.startsWith(p))?.[1] ?? "Visão geral";
  const mac = useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );

  return (
    <div className="nao-imprimir border-borda fundo-barra sticky top-0 z-20 hidden h-14 items-center gap-3 border-b px-6 lg:flex">
      <nav aria-label="Você está em" className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
        <span className="text-texto-3 truncate">{dados.empresa.nome}</span>
        <span className="text-texto-3" aria-hidden>
          /
        </span>
        <span className="truncate font-medium">{titulo}</span>
      </nav>
      <div className="ml-2">
        <SeletorMes compacto />
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onBuscar}
        aria-label="Buscar ou executar"
        className="border-borda-forte text-texto-3 hover:bg-superficie-2 hover:text-texto-2 flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-[13px] whitespace-nowrap xl:w-[220px]"
      >
        <Search className="size-3.5" aria-hidden /> <span className="hidden xl:inline">Buscar ou executar…</span>
        <kbd className="ml-auto hidden xl:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <button type="button" onClick={abrirAssistente} className="btn btn-secundario btn-sm gap-1.5" data-dica="Perguntar sobre seus gastos">
        <Sparkles className="size-3.5" aria-hidden /> Pergunte
      </button>
      <button type="button" onClick={abrirCompartilhar} className="btn btn-secundario btn-sm gap-2" aria-label="Compartilhar e gerenciar acesso">
        <PilhaAvatares membros={dados.equipe} max={3} tamanho={18} />
        <Share2 className="size-3.5" aria-hidden /> <span className="hidden xl:inline">Compartilhar</span>
      </button>
      {podeEditar && (
        <button type="button" onClick={() => abrirAdicionar()} className="btn btn-primario btn-sm" data-dica="Novo lançamento (N)">
          <Plus className="size-4" strokeWidth={2.4} aria-hidden /> Novo
        </button>
      )}
    </div>
  );
}
