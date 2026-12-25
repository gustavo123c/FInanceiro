"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, CalendarClock, Gauge, HandCoins, Send, Sparkles } from "lucide-react";
import { cancelarPush, enviarTestePush, inscreverPush } from "@/app/acoes-push";
import { useApp } from "@/components/app/contexto";
import { Secao } from "./comum";
import { semQueda } from "@/lib/acao-cliente";

type Estado = "carregando" | "sem-suporte" | "iphone-instalar" | "so-publicado" | "bloqueado" | "desligado" | "ligado";

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function paraBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function nomeDoAparelho() {
  const ua = navigator.userAgent;
  const sistema = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : "Computador";
  const navegador = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "navegador";
  return `${sistema} · ${navegador}`;
}

async function registro() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
}

async function lerEstado(): Promise<Estado> {
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  const instalado = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return ios && !instalado ? "iphone-instalar" : "sem-suporte";
  if (process.env.NODE_ENV !== "production" || !CHAVE_PUBLICA) return "so-publicado";
  if (Notification.permission === "denied") return "bloqueado";
  const reg = await navigator.serviceWorker.getRegistration();
  const inscricao = await reg?.pushManager.getSubscription();
  return inscricao && Notification.permission === "granted" ? "ligado" : "desligado";
}

const AVISOS = [
  { Icone: CalendarClock, texto: "Na véspera do vencimento de contas fixas e contas a pagar." },
  { Icone: HandCoins, texto: "No dia seguinte, o que era para ter entrado e ainda está em aberto." },
  { Icone: Gauge, texto: "Quando uma categoria passa de 80% do limite, e quando estoura." },
  { Icone: Sparkles, texto: "Domingo: quanto você gastou na semana, comparado com a anterior." },
];

export function SecaoNotificacoes() {
  const { toast } = useApp();
  const [estado, setEstado] = useState<Estado>("carregando");
  const [pendente, iniciar] = useTransition();

  useEffect(() => {
    let vivo = true;
    lerEstado().then((e) => vivo && setEstado(e));
    return () => {
      vivo = false;
    };
  }, []);

  function ligar() {
    iniciar(async () => {
      try {
        const permissao = await Notification.requestPermission();
        if (permissao !== "granted") {
          setEstado(permissao === "denied" ? "bloqueado" : "desligado");
          return;
        }
        const reg = await registro();
        await navigator.serviceWorker.ready;
        const inscricao =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(CHAVE_PUBLICA) }));
        const r = await inscreverPush(inscricao.toJSON(), nomeDoAparelho());
        if (!r.ok) {
          toast({ mensagem: r.erro, tipo: "erro" });
          return;
        }
        setEstado("ligado");
        toast({ mensagem: "Notificações ligadas neste aparelho" });
      } catch {
        toast({ mensagem: "Não consegui ligar as notificações neste navegador.", tipo: "erro" });
      }
    });
  }

  function desligar() {
    iniciar(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const inscricao = await reg?.pushManager.getSubscription();
      if (inscricao) {
        // Desligar no aparelho já basta para os avisos pararem; o servidor apaga a inscrição morta no próximo envio.
        await semQueda(() => cancelarPush(inscricao.endpoint));
        await inscricao.unsubscribe();
      }
      setEstado("desligado");
      toast({ mensagem: "Notificações desligadas neste aparelho" });
    });
  }

  function testar() {
    iniciar(async () => {
      const r = await semQueda(() => enviarTestePush());
      toast(r.ok ? { mensagem: r.mensagem ?? "Aviso de teste enviado" } : { mensagem: r.erro, tipo: "erro" });
    });
  }

  return (
    <Secao id="notificacoes" titulo="Notificações" descricao="Avisos no celular ou no computador, uma vez por dia de manhã, só quando há algo importante.">
      <ul className="space-y-2">
        {AVISOS.map(({ Icone, texto }) => (
          <li key={texto} className="text-texto-2 flex gap-2.5 text-[13.5px]">
            <Icone className="text-marca mt-0.5 size-4 shrink-0" aria-hidden /> {texto}
          </li>
        ))}
      </ul>

      <div className="mt-4" aria-live="polite">
        {estado === "carregando" && <div className="esqueleto h-9 w-48 rounded-lg" aria-hidden />}
        {estado === "ligado" && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-entrada mr-2 flex items-center gap-1.5 text-[14px] font-medium">
              <Bell className="size-4" aria-hidden /> Ligadas neste aparelho
            </span>
            <button type="button" className="btn btn-secundario" onClick={testar} disabled={pendente}>
              <Send className="size-4" aria-hidden /> Enviar um teste
            </button>
            <button type="button" className="btn btn-fantasma" onClick={desligar} disabled={pendente}>
              <BellOff className="size-4" aria-hidden /> Desligar
            </button>
          </div>
        )}
        {estado === "desligado" && (
          <button type="button" className="btn btn-primario" onClick={ligar} disabled={pendente}>
            <Bell className="size-4" aria-hidden /> {pendente ? "Ligando…" : "Ligar neste aparelho"}
          </button>
        )}
        {estado === "bloqueado" && (
          <p className="bg-alerta-suave rounded-lg px-3 py-2 text-[13.5px]">
            As notificações estão bloqueadas para este site. Libere nas configurações do navegador (no cadeado ao lado do endereço) e volte aqui.
          </p>
        )}
        {estado === "iphone-instalar" && (
          <p className="bg-superficie-2 rounded-lg px-3 py-2 text-[13.5px]">
            No iPhone, primeiro adicione o Saldo à Tela de Início: toque em <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>. Depois abra o Saldo por
            lá e volte aqui.
          </p>
        )}
        {estado === "sem-suporte" && (
          <p className="text-texto-2 text-[13.5px]">Este navegador não recebe notificações. Tente pelo Chrome, Edge, Firefox ou Safari.</p>
        )}
        {estado === "so-publicado" && <p className="text-texto-2 text-[13.5px]">As notificações funcionam no site publicado.</p>}
      </div>
    </Secao>
  );
}
