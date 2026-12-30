"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { DadosApp, TransacaoVista } from "@/lib/tipos-app";
import type { TipoMovimento } from "@/lib/financas/tipos";
import { cancelarLancamentos, duplicarLancamento, reabrirLancamentos } from "@/app/acoes-lancamentos";
import { alternarPrivado, aplicarMovimento, avisarMovimentoParado } from "@/lib/preferencias";
import { Contexto, type AvisoToast, type ContextoApp } from "./contexto";
import { Toasts, type ToastAtivo } from "./Toasts";
import { BarraInferior, Header } from "./Header";
import { AjudaAtalhos, Assistente, ModalAdicionar, ModalCompartilhar, Paleta, PainelEdicao, Racha, useAparelhoLivre } from "./Janelas";
import type { Preenchido } from "./ModalAdicionar";
import { useMes } from "./navegacao";
import { BarraTopo, Lateral } from "./Lateral";
import { NavegacaoFluida } from "./NavegacaoFluida";
import { BancosEmDia } from "./BancosEmDia";
import { Conexao } from "./Conexao";
import { AoRolar } from "@/components/efeitos/AoRolar";
import { Ponteiro } from "@/components/efeitos/Ponteiro";
import { DetalhesSuaves } from "./DetalhesSuaves";
import { TransicaoMes } from "./TransicaoMes";
import { PuxarAtualizar } from "./PuxarAtualizar";
import { semQueda } from "@/lib/acao-cliente";

const digitando = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export function AppShell({ dados, children }: { dados: DadosApp; children: React.ReactNode }) {
  const router = useRouter();
  const caminho = usePathname();
  const { vale: mesVale, anterior, proximo } = useMes();
  const [toasts, setToasts] = useState<ToastAtivo[]>([]);
  const [adicionar, setAdicionar] = useState<{ aberta: boolean; tipo: TipoMovimento; voz?: boolean; texto?: string; preenchido?: Preenchido }>({
    aberta: false,
    tipo: "saida",
  });
  const [edicao, setEdicao] = useState<TransacaoVista | null>(null);
  const [paleta, setPaleta] = useState(false);
  const [ajuda, setAjuda] = useState(false);
  const [compartilhar, setCompartilhar] = useState(false);
  const [assistente, setAssistente] = useState<{ aberto: boolean; pergunta?: { texto: string } }>({ aberto: false });
  const [racha, setRacha] = useState<TransacaoVista | null>(null);
  const [destacado, setDestacado] = useState<string | null>(null);
  const livre = useAparelhoLivre();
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

  const cancelar = useCallback(
    async (ids: string[]) => {
      const r = await semQueda(() => cancelarLancamentos(ids));
      if (!r.ok) return toast({ mensagem: "Não foi possível cancelar.", tipo: "erro" });
      const n = r.ids.length;
      toast({
        mensagem: n === 1 ? "Lançamento cancelado. Saiu dos totais" : `${n} lançamentos cancelados. Saíram dos totais`,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            const ok = await semQueda(() => reabrirLancamentos(r.ids));
            if (!ok.ok) toast({ mensagem: "Não foi possível reabrir.", tipo: "erro" });
          },
        },
      });
    },
    [toast],
  );

  const duplicar = useCallback(
    async (id: string) => {
      const r = await semQueda(() => duplicarLancamento(id));
      if (!r.ok) return toast({ mensagem: "erro" in r ? r.erro : "Não foi possível duplicar.", tipo: "erro" });
      destacar(r.id);
      toast({
        mensagem: "Duplicado com a data de hoje",
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            const c = await semQueda(() => cancelarLancamentos([r.id]));
            if (!c.ok) toast({ mensagem: "Não foi possível desfazer. A cópia continua salva.", tipo: "erro" });
          },
        },
      });
    },
    [toast, destacar],
  );

  const ctx: ContextoApp = useMemo(
    () => ({
      dados,
      podeEditar: dados.papel !== "visualizador",
      membro: (id) => (id ? (dados.equipe.find((m) => m.id === id) ?? null) : null),
      abrirCompartilhar: () => setCompartilhar(true),
      abrirAssistente: () => setAssistente({ aberto: true }),
      fazerPergunta: (texto) => setAssistente({ aberto: true, pergunta: { texto } }),
      abrirRacha: setRacha,
      toast,
      abrirAdicionar: (o) => setAdicionar({ aberta: true, tipo: o?.tipo ?? "saida", voz: o?.voz, texto: o?.texto }),
      abrirEdicao: setEdicao,
      destacado,
      destacar,
      cancelar,
      duplicar,
    }),
    [dados, toast, destacado, destacar, cancelar, duplicar],
  );

  // Chegou pelo atalho "Falar um lançamento" (?falar=1) ou pelo "Compartilhar → Saldo" (?compartilhado=1).
  useEffect(() => {
    const url = new URL(window.location.href);
    const falar = url.searchParams.get("falar") === "1";
    const compartilhado = url.searchParams.get("compartilhado") === "1";
    if (!falar && !compartilhado) return;
    url.searchParams.delete("falar");
    url.searchParams.delete("compartilhado");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    if (dados.papel === "visualizador") return;
    let preenchido: Preenchido | undefined;
    if (compartilhado) {
      const c = document.cookie.split("; ").find((x) => x.startsWith("saldo-compartilhado="));
      document.cookie = "saldo-compartilhado=; path=/; max-age=0";
      try {
        preenchido = c ? (JSON.parse(decodeURIComponent(c.slice(c.indexOf("=") + 1))) as Preenchido) : undefined;
      } catch {
        preenchido = undefined;
      }
    }
    // Estado vindo de fora (URL/cookie) só existe no navegador, depois da primeira pintura.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAdicionar({ aberta: true, tipo: preenchido?.lido?.tipo ?? "saida", voz: falar, preenchido });
  }, [dados.papel]);

  // No computador é comum o sistema desligar as animações sem a pessoa saber: diz uma vez por que o site está parado.
  useEffect(() => {
    if (avisarMovimentoParado())
      toast({
        mensagem: "As animações estão paradas porque este computador pede menos movimento.",
        duracao: 15000,
        acao: { rotulo: "Ligar no Saldo", executar: () => aplicarMovimento("completo") },
      });
  }, [toast]);

  // Atalhos globais
  useEffect(() => {
    const ao = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaleta((p) => !p);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || digitando(e.target) || document.querySelector("dialog[open], [data-tela-cheia]")) return;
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
      } else if (mesVale && e.key === "ArrowLeft") {
        anterior();
      } else if (mesVale && e.key === "ArrowRight") {
        proximo();
      }
    };
    window.addEventListener("keydown", ao);
    return () => window.removeEventListener("keydown", ao);
  }, [mesVale, anterior, proximo, caminho, router, toast, dados.papel]);

  return (
    <Contexto.Provider value={ctx}>
      <NavegacaoFluida>
        <a
          href="#conteudo"
          className="focus:bg-superficie sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:px-3 focus:py-2"
        >
          Pular para o conteúdo
        </a>
        <Lateral onAtalhos={() => setAjuda(true)} />
        <div className="area-principal lg:pl-[248px]">
          <Header onBuscar={() => setPaleta(true)} onAtalhos={() => setAjuda(true)} />
          <BarraTopo onBuscar={() => setPaleta(true)} />
          <main id="conteudo" className="container-app pt-6 pb-[calc(96px+env(safe-area-inset-bottom))] md:pt-8 lg:px-8 lg:pb-16">
            <Conexao />
            {children}
          </main>
        </div>
        <BarraInferior />
        <TransicaoMes />
        <DetalhesSuaves />
        <AoRolar />
        <Ponteiro />
        <PuxarAtualizar />
        <BancosEmDia />
        {(livre || compartilhar) && <ModalCompartilhar aberta={compartilhar} onFechar={() => setCompartilhar(false)} />}
        {(livre || assistente.aberto) && (
          <Assistente aberta={assistente.aberto} pedido={assistente.pergunta} onFechar={() => setAssistente({ aberto: false })} />
        )}
        {(livre || racha) && <Racha transacao={racha} onFechar={() => setRacha(null)} />}
        {(livre || adicionar.aberta) && (
          <ModalAdicionar
            aberta={adicionar.aberta}
            tipoInicial={adicionar.tipo}
            voz={adicionar.voz}
            textoInicial={adicionar.texto}
            preenchido={adicionar.preenchido}
            onFechar={() => setAdicionar((a) => ({ ...a, aberta: false, voz: false, texto: undefined, preenchido: undefined }))}
          />
        )}
        {(livre || edicao) && <PainelEdicao transacao={edicao} onFechar={() => setEdicao(null)} />}
        {(livre || paleta) && <Paleta aberta={paleta} onFechar={() => setPaleta(false)} />}
        {(livre || ajuda) && <AjudaAtalhos aberta={ajuda} onFechar={() => setAjuda(false)} />}
        <Toasts lista={toasts} remover={removerToast} />
      </NavegacaoFluida>
    </Contexto.Provider>
  );
}
