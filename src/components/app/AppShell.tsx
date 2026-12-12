"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { DadosApp, TransacaoVista } from "@/lib/tipos-app";
import type { TipoMovimento } from "@/lib/financas/tipos";
import { duplicarLancamento, excluirLancamentos, restaurarLancamentos } from "@/app/acoes";
import { alternarPrivado } from "@/lib/preferencias";
import { Contexto, type AvisoToast, type ContextoApp } from "./contexto";
import { Toasts, type ToastAtivo } from "./Toasts";
import { BarraInferior, Header } from "./Header";
import { ModalAdicionar } from "./ModalAdicionar";
import { PainelEdicao } from "./PainelEdicao";
import { AjudaAtalhos, Paleta } from "./Paleta";
import { useMes } from "./navegacao";
import { BarraTopo, Lateral } from "./Lateral";
import { ModalCompartilhar } from "./ModalCompartilhar";
import { NavegacaoFluida } from "./NavegacaoFluida";

const digitando = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export function AppShell({ dados, children }: { dados: DadosApp; children: React.ReactNode }) {
  const router = useRouter();
  const caminho = usePathname();
  const { anterior, proximo } = useMes();
  const [toasts, setToasts] = useState<ToastAtivo[]>([]);
  const [adicionar, setAdicionar] = useState<{ aberta: boolean; tipo: TipoMovimento }>({ aberta: false, tipo: "saida" });
  const [edicao, setEdicao] = useState<TransacaoVista | null>(null);
  const [paleta, setPaleta] = useState(false);
  const [ajuda, setAjuda] = useState(false);
  const [compartilhar, setCompartilhar] = useState(false);
  const [destacado, setDestacado] = useState<string | null>(null);
  const seq = useRef(0);

  const toast = useCallback((t: AvisoToast) => {
    seq.current += 1;
    const id = seq.current;
    setToasts((l) => [...l, { ...t, id }]);
  }, []);
  const removerToast = useCallback((id: number) => setToasts((l) => l.filter((t) => t.id !== id)), []);

  const destacar = useCallback((id: string) => {
    setDestacado(id);
    setTimeout(() => setDestacado((d) => (d === id ? null : d)), 2500);
  }, []);

  const excluir = useCallback(
    async (ids: string[]) => {
      const r = await excluirLancamentos(ids);
      if (!r.ok) return toast({ mensagem: "Não foi possível excluir.", tipo: "erro" });
      const n = r.removidas.length;
      toast({
        mensagem: n === 1 ? "Lançamento excluído" : `${n} lançamentos excluídos`,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            const ok = await restaurarLancamentos(r.removidas);
            if (!ok.ok) toast({ mensagem: "Não foi possível restaurar.", tipo: "erro" });
          },
        },
      });
    },
    [toast],
  );

  const duplicar = useCallback(
    async (id: string) => {
      const r = await duplicarLancamento(id);
      if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível duplicar.", tipo: "erro" });
      destacar(r.id);
      toast({ mensagem: "Duplicado com a data de hoje", acao: { rotulo: "Desfazer", executar: async () => void (await excluirLancamentos([r.id])) } });
    },
    [toast, destacar],
  );

  const ctx: ContextoApp = useMemo(
    () => ({
      dados,
      podeEditar: dados.papel !== "visualizador",
      membro: (id) => (id ? (dados.equipe.find((m) => m.id === id) ?? null) : null),
      abrirCompartilhar: () => setCompartilhar(true),
      toast,
      abrirAdicionar: (o) => setAdicionar({ aberta: true, tipo: o?.tipo ?? "saida" }),
      abrirEdicao: setEdicao,
      destacado,
      destacar,
      excluir,
      duplicar,
    }),
    [dados, toast, destacado, destacar, excluir, duplicar],
  );

  // Atalhos globais
  useEffect(() => {
    const ao = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaleta((p) => !p);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || digitando(e.target) || document.querySelector("dialog[open]")) return;
      if (e.key === "n" || e.key === "N") {
        if (e.shiftKey || dados.papel === "visualizador") return;
        e.preventDefault();
        setAdicionar({ aberta: true, tipo: "saida" });
      } else if (e.key === "H" && e.shiftKey) {
        e.preventDefault();
        const p = alternarPrivado();
        toast({ mensagem: p ? "Valores escondidos (⇧H para mostrar)" : "Valores visíveis" });
      } else if (e.key === "?") {
        e.preventDefault();
        setAjuda(true);
      } else if (e.key === "/") {
        e.preventDefault();
        if (caminho.startsWith("/transacoes")) window.dispatchEvent(new Event("focar-busca"));
        else router.push("/transacoes?buscar=1");
      } else if (e.key === "ArrowLeft") {
        anterior();
      } else if (e.key === "ArrowRight") {
        proximo();
      }
    };
    window.addEventListener("keydown", ao);
    return () => window.removeEventListener("keydown", ao);
  }, [anterior, proximo, caminho, router, toast, dados.papel]);

  return (
    <Contexto.Provider value={ctx}>
      <NavegacaoFluida>
        <a
          href="#conteudo"
          className="focus:bg-superficie sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:px-3 focus:py-2"
        >
          Pular para o conteúdo
        </a>
        <Lateral onAtalhos={() => setAjuda(true)} contagens={dados.contagens} />
        <div className="area-principal lg:pl-[248px]">
          <Header onBuscar={() => setPaleta(true)} onAtalhos={() => setAjuda(true)} />
          <BarraTopo onBuscar={() => setPaleta(true)} />
          <main id="conteudo" className="container-app pt-6 pb-[calc(96px+env(safe-area-inset-bottom))] md:pt-8 lg:px-8 lg:pb-16">
            {children}
          </main>
        </div>
        <BarraInferior />
        <ModalCompartilhar aberta={compartilhar} onFechar={() => setCompartilhar(false)} />
        <ModalAdicionar aberta={adicionar.aberta} tipoInicial={adicionar.tipo} onFechar={() => setAdicionar((a) => ({ ...a, aberta: false }))} />
        <PainelEdicao transacao={edicao} onFechar={() => setEdicao(null)} />
        <Paleta aberta={paleta} onFechar={() => setPaleta(false)} />
        <AjudaAtalhos aberta={ajuda} onFechar={() => setAjuda(false)} />
        <Toasts lista={toasts} remover={removerToast} />
      </NavegacaoFluida>
    </Contexto.Provider>
  );
}
