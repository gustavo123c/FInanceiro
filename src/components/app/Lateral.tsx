"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronsUpDown, Eye, EyeOff, Keyboard, LogOut, Plus, Search, Settings, Share2, Sparkles, Users } from "lucide-react";
import { sair } from "@/app/acoes-sessao";
import { limparPaginasOffline } from "@/lib/fila-offline";
import { alternarPrivado, assinarPreferencias, privadoAtivo } from "@/lib/preferencias";
import { PAPEIS } from "@/lib/atividade";
import { Avatar, PilhaAvatares } from "@/components/ui/Equipe";
import { SimboloSaldo } from "@/components/ui/Marca";
import { useIndicadorDeslizante } from "@/components/ui/Indicador";
import { ItemAnimacoes } from "./ItemAnimacoes";
import { useApp } from "./contexto";
import { SeletorEmpresa } from "./SeletorEmpresa";
import { SeletorMes } from "./Header";
import { tituloDaTela, useTelas } from "./telas";
import { useFora } from "./useFora";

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

/** As telas do dia a dia ficam à vista; as outras, recolhidas por assunto. O grupo da tela atual abre sozinho. */
function Grupo({ titulo, aberto, espera, children }: { titulo: string | null; aberto: boolean; espera: number; children: React.ReactNode }) {
  if (!titulo) return <div className="space-y-0.5 pb-3">{children}</div>;
  return (
    <details open={aberto} className="group/menu">
      <summary className="nav-item cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{titulo}</span>
        {espera > 0 && <span className="valor text-texto-3 text-[13px] group-open/menu:hidden">{espera}</span>}
        <ChevronDown className="text-texto-3 size-4 shrink-0 transition-transform duration-200 group-open/menu:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-0.5 pb-2">{children}</div>
    </details>
  );
}

/** Navegação lateral do computador (lg+). No celular/tablet ficam o Header, a BarraInferior e o "Mais". */
export function Lateral({ onAtalhos }: { onAtalhos: () => void }) {
  const { dados, abrirCompartilhar } = useApp();
  const grupos = useTelas();
  const ativa = grupos.flatMap((g) => g.telas).find((t) => t.ativa)?.chave ?? "";
  const { caixa, indicador } = useIndicadorDeslizante<HTMLElement>(ativa, true);

  return (
    <aside className="border-borda fundo-lateral fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r lg:flex">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <span className="logo-marca size-7 rounded-[7px]">
          <SimboloSaldo className="size-4" />
        </span>
        <span className="text-[17px] font-semibold tracking-[-0.02em]">Saldo</span>
      </div>
      <div className="px-2.5 pb-2">
        <SeletorEmpresa />
      </div>

      <nav ref={caixa} aria-label="Principal" className="relative flex-1 space-y-1 overflow-y-auto px-2.5 py-2">
        <span ref={indicador} className="nav-marca indicador-deslizante pointer-events-none absolute top-0 left-0 opacity-0" aria-hidden />
        {grupos.map((g) => (
          <Grupo key={g.titulo} titulo={g.titulo} aberto={g.telas.some((t) => t.ativa)} espera={g.telas.reduce((s, t) => s + t.contagem, 0)}>
            {g.telas.map((t) => (
              <Link key={t.chave} href={t.href} aria-current={t.ativa ? "page" : undefined} data-alvo-ativo={t.ativa} className="nav-item">
                <t.Icone className="size-4 shrink-0" aria-hidden strokeWidth={1.9} />
                <span className="flex-1 truncate">{t.rotulo}</span>
                {t.contagem > 0 && <span className="valor text-texto-3 text-[12px]">{t.contagem}</span>}
              </Link>
            ))}
            {g.titulo === "Empresa" && (
              <button type="button" onClick={abrirCompartilhar} className="nav-item w-full">
                <Users className="size-4 shrink-0" aria-hidden strokeWidth={1.9} />
                <span className="flex-1 text-left">Equipe e acesso</span>
                <PilhaAvatares membros={dados.equipe} max={3} tamanho={18} />
              </button>
            )}
          </Grupo>
        ))}
      </nav>

      <div className="border-borda border-t p-2.5">
        <CartaoUsuario onAtalhos={onAtalhos} />
      </div>
    </aside>
  );
}

/** Barra superior do computador: contexto da página, período, busca, equipe e ação principal. */
export function BarraTopo({ onBuscar }: { onBuscar: () => void }) {
  const caminho = usePathname();
  const { dados, abrirAdicionar, abrirCompartilhar, abrirAssistente, podeEditar } = useApp();
  const titulo = tituloDaTela(caminho);
  const mac = useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );

  return (
    <div className="nao-imprimir border-borda fundo-barra sticky top-0 z-20 hidden h-14 items-center gap-3 border-b px-6 lg:flex">
      <nav aria-label="Você está em" className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
        {/* Falta espaço: quem encolhe é a empresa, que já está no menu ao lado. O nome da tela fica inteiro. */}
        <span className="text-texto-3 min-w-0 truncate max-xl:hidden">{dados.empresa.nome}</span>
        <span className="text-texto-3 max-xl:hidden" aria-hidden>
          /
        </span>
        <span className="shrink-0 font-medium whitespace-nowrap">{titulo}</span>
      </nav>
      <div className="ml-2">
        <SeletorMes compacto />
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onBuscar}
        aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
        className="border-borda-forte text-texto-3 hover:bg-superficie-2 hover:text-texto-2 flex h-8 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-[13px] whitespace-nowrap xl:w-[220px]"
      >
        <Search className="size-3.5" aria-hidden /> <span className="max-xl:sr-only">Buscar, lançar…</span>
        <kbd aria-hidden className="ml-auto hidden xl:inline">
          {mac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>
      <button type="button" onClick={abrirAssistente} className="btn btn-fantasma btn-sm gap-1.5" data-dica="Perguntar sobre seus gastos">
        <Sparkles className="size-3.5" aria-hidden /> Pergunte
      </button>
      <button type="button" onClick={abrirCompartilhar} className="btn btn-fantasma btn-sm gap-2">
        <PilhaAvatares membros={dados.equipe} max={3} tamanho={18} />
        <Share2 className="size-3.5" aria-hidden /> <span className="max-xl:sr-only">Compartilhar</span>
      </button>
      {podeEditar && (
        <button type="button" onClick={() => abrirAdicionar()} className="btn btn-primario btn-sm" data-dica="Novo lançamento (N)">
          <Plus className="size-4" strokeWidth={2.4} aria-hidden /> Novo
        </button>
      )}
    </div>
  );
}
