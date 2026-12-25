"use client";

import { limparPaginasOffline } from "@/lib/fila-offline";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookUser,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Eye,
  FileBarChart,
  FileText,
  Keyboard,
  Landmark,
  Link2,
  ListChecks,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { sair } from "@/app/acoes";
import { MESES, rotuloMes } from "@/lib/financas/periodo";
import { alternarPrivado } from "@/lib/preferencias";
import { PAGINAS, estaAtivo, useMes } from "./navegacao";
import { useDestino } from "./NavegacaoFluida";
import { ItemAnimacoes } from "./ItemAnimacoes";
import { useApp } from "./contexto";
import { SimboloSaldo } from "@/components/ui/Marca";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";

const nadaAssinar = () => () => {};

function useFora(ref: React.RefObject<HTMLElement | null>, aberto: boolean, fechar: () => void) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fechar();
    };
    const k = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("mousedown", f);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", f);
      document.removeEventListener("keydown", k);
    };
  }, [aberto, fechar, ref]);
}

export function SeletorMes({ compacto }: { compacto?: boolean }) {
  const { mes, anterior, proximo, irPara } = useMes();
  const [aberto, setAberto] = useState(false);
  const [ano, setAno] = useState(Number(mes.slice(0, 4)));
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));

  return (
    <div ref={ref} className="relative flex items-center">
      <button type="button" onClick={anterior} className="btn btn-fantasma btn-icone alvo-44 size-9" aria-label="Mês anterior" data-dica="Mês anterior (←)">
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          setAno(Number(mes.slice(0, 4)));
          setAberto(!aberto);
        }}
        aria-expanded={aberto}
        aria-haspopup="dialog"
        className={`hover:bg-superficie-2 alvo-44 h-9 rounded-lg px-2 text-[14px] font-semibold whitespace-nowrap max-[399px]:px-0 ${compacto ? "min-w-0" : "md:min-w-[132px]"}`}
        aria-label={`Escolher mês: ${rotuloMes(mes)}`}
      >
        {/* Em telas estreitas o mês encurta ("Dez 2026") para o topo caber sem rolagem lateral. */}
        <span key={mes} className="mes-rotulo">
          <span className="max-[399px]:hidden">{rotuloMes(mes)}</span>
          <span className="hidden capitalize max-[399px]:inline">{`${MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)} ${mes.slice(0, 4)}`}</span>
        </span>
      </button>
      <button type="button" onClick={proximo} className="btn btn-fantasma btn-icone alvo-44 size-9" aria-label="Próximo mês" data-dica="Próximo mês (→)">
        <ChevronRight className="size-4" />
      </button>
      {aberto && (
        <div role="dialog" aria-label="Escolher mês" className="menu top-11 left-1/2 w-[264px] -translate-x-1/2 p-3">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" className="btn btn-fantasma btn-icone alvo-44 size-8" aria-label="Ano anterior" onClick={() => setAno(ano - 1)}>
              <ChevronLeft className="size-4" />
            </button>
            <span className="tabular text-sm font-semibold">{ano}</span>
            <button type="button" className="btn btn-fantasma btn-icone alvo-44 size-8" aria-label="Próximo ano" onClick={() => setAno(ano + 1)}>
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MESES.map((nome, i) => {
              const valor = `${ano}-${String(i + 1).padStart(2, "0")}`;
              return (
                <button
                  key={valor}
                  type="button"
                  onClick={() => {
                    irPara(valor);
                    setAberto(false);
                  }}
                  className={`h-11 rounded-lg text-[14px] capitalize md:h-9 md:text-[13px] ${valor === mes ? "bg-marca-suave text-marca font-semibold" : "hover:bg-superficie-2"}`}
                >
                  {nome.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuUsuario({ onAtalhos }: { onAtalhos: () => void }) {
  const { dados } = useApp();
  const [aberto, setAberto] = useState(false);
  const [privado, setPrivado] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useFora(ref, aberto, () => setAberto(false));
  useEffect(() => {
    const ler = () => setPrivado(document.documentElement.dataset.privado === "1");
    ler();
    window.addEventListener("privado", ler);
    return () => window.removeEventListener("privado", ler);
  }, []);
  const nome = dados.perfil.nome || dados.email || "Você";
  const inicial = nome.trim().charAt(0).toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        aria-label="Menu da conta"
        className="group alvo-44 grid place-items-center rounded-full"
      >
        <span className="bg-superficie-3 text-texto group-hover:ring-borda-forte grid size-9 place-items-center rounded-full text-[14px] font-semibold group-hover:ring-2">
          {inicial}
        </span>
      </button>
      {aberto && (
        <div role="menu" className="menu top-11 right-0">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium">{dados.perfil.nome || "Sua conta"}</p>
            {dados.email && <p className="text-texto-3 truncate text-[12px]">{dados.email}</p>}
          </div>
          <div className="bg-borda my-1 h-px" />
          <button type="button" role="menuitem" className="menu-item" onClick={() => setPrivado(alternarPrivado())}>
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
          <Link href="/relatorios" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <FileBarChart className="text-texto-2 size-4" /> Relatórios
          </Link>
          <Link href="/vencimentos" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <CalendarClock className="text-texto-2 size-4" /> A pagar e a receber
          </Link>
          <Link href="/conciliacao" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <ListChecks className="text-texto-2 size-4" /> Conciliação
          </Link>
          {dados.bancos && (
            <Link href="/bancos" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
              <Link2 className="text-texto-2 size-4" /> Bancos
            </Link>
          )}
          <Link href="/contas" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <Landmark className="text-texto-2 size-4" /> Contas
          </Link>
          <Link href="/documentos" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <FileText className="text-texto-2 size-4" /> Documentos
          </Link>
          <Link href="/cadastros" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <BookUser className="text-texto-2 size-4" /> Cadastros
          </Link>
          <Link href="/ajustes" role="menuitem" className="menu-item" onClick={() => setAberto(false)}>
            <Settings className="text-texto-2 size-4" /> Ajustes
          </Link>
          <div className="bg-borda my-1 h-px" />
          <form action={sair} onSubmit={() => void limparPaginasOffline()}>
            <button type="submit" role="menuitem" className="menu-item">
              <LogOut className="text-texto-2 size-4" /> Sair
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function Header({ onBuscar, onAtalhos }: { onBuscar: () => void; onAtalhos: () => void }) {
  const { link } = useMes();
  const { abrirAdicionar, abrirAssistente, podeEditar } = useApp();
  // Lido do navegador sem efeito: no servidor vale "false" e no cliente o valor real.
  const mac = useSyncExternalStore(
    nadaAssinar,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );

  return (
    <header className="nao-imprimir border-borda fundo-barra sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] lg:hidden">
      <div className="container-app flex h-16 items-center gap-1 max-[399px]:gap-0 md:gap-4">
        <Link href={link("/")} className="alvo-44 flex items-center gap-2 font-semibold tracking-tight" aria-label="Saldo, início">
          <span className="logo-marca size-8 rounded-lg">
            <SimboloSaldo className="size-[18px]" />
          </span>
          <span className="hidden md:inline">Saldo</span>
        </Link>

        <div className="flex flex-1 justify-center md:justify-end">
          <SeletorMes />
        </div>

        <button
          type="button"
          onClick={onBuscar}
          className="border-borda-forte text-texto-3 hover:bg-superficie-2 hover:text-texto-2 hidden h-9 items-center gap-2 rounded-lg border px-3 text-[14px] md:flex"
        >
          <Search className="size-4" aria-hidden /> Buscar
          <kbd className="ml-3">{mac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
        <button type="button" onClick={abrirAssistente} className="btn btn-fantasma btn-icone alvo-44 size-9 md:hidden" aria-label="Pergunte sobre seus gastos">
          <Sparkles className="size-5" />
        </button>
        <button type="button" onClick={onBuscar} className="btn btn-fantasma btn-icone alvo-44 size-9 md:hidden" aria-label="Buscar">
          <Search className="size-5" />
        </button>

        {podeEditar && (
          <button type="button" onClick={() => abrirAdicionar()} className="btn btn-primario hidden md:inline-flex" data-dica="Adicionar (N)">
            <Plus className="size-4" strokeWidth={2.5} aria-hidden /> Adicionar
          </button>
        )}

        <MenuUsuario onAtalhos={onAtalhos} />
      </div>
    </header>
  );
}

export function BarraInferior() {
  const caminho = usePathname();
  const { link } = useMes();
  const { abrirAdicionar, podeEditar } = useApp();
  const [a, b, c, d] = PAGINAS;
  const destino = useDestino();
  const { caixa, indicador: pilula } = useIndicadorDeslizante<HTMLDivElement>(destino ?? caminho, true);

  return (
    <nav
      aria-label="Principal"
      className="nao-imprimir border-borda fundo-barra fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div ref={caixa} className="relative flex items-center px-1">
        {/* Uma pílula só, que desliza até a aba tocada */}
        <span ref={pilula} className="indicador-deslizante bg-marca-suave pointer-events-none absolute top-0 left-0 rounded-full opacity-0" aria-hidden />
        <Aba p={a} caminho={caminho} href={link(a.href)} />
        <Aba p={b} caminho={caminho} href={link(b.href)} />
        {podeEditar ? (
          <div className="flex flex-1 justify-center">
            <button
              type="button"
              onClick={() => abrirAdicionar()}
              aria-label="Adicionar lançamento"
              className="fab-marca grid size-12 place-items-center rounded-[14px]"
            >
              <Plus className="size-6" strokeWidth={2.5} />
            </button>
          </div>
        ) : (
          <div className="flex-1" />
        )}
        <Aba p={c} caminho={caminho} href={link(c.href)} />
        <Aba p={d} caminho={caminho} href={link(d.href)} />
      </div>
    </nav>
  );
}

function Aba({ p, caminho, href }: { p: (typeof PAGINAS)[number]; caminho: string; href: string }) {
  // Acende na hora do toque, antes de a próxima tela chegar.
  const destino = useDestino();
  const ativo = estaAtivo(destino ? destino.split("?")[0] : caminho, p.href);
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={`group flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] font-medium ${ativo ? "text-marca" : "text-texto-3"}`}
    >
      <span
        className="aba-pilula relative grid h-7 w-12 place-items-center rounded-full transition-transform duration-200 group-active:scale-90"
        data-ativa={ativo}
        data-alvo-ativo={ativo}
      >
        <p.Icone className="size-[22px]" strokeWidth={ativo ? 2.3 : 1.8} aria-hidden />
      </span>
      {p.rotulo}
    </Link>
  );
}
