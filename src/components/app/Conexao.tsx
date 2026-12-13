"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, WifiOff } from "lucide-react";
import { criarLancamento } from "@/app/acoes";
import { assinarFila, ehErroDeRede, lerFila, tirarDaFila, type ItemFila } from "@/lib/fila-offline";
import { useApp } from "./contexto";

const assinarRede = (aviso: () => void) => {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
};

/** Liga o modo offline (service worker), mostra quando está sem internet e envia o que ficou guardado. */
export function Conexao() {
  const { dados, toast } = useApp();
  const router = useRouter();
  const usuario = dados.perfil.id;
  const online = useSyncExternalStore(
    assinarRede,
    () => navigator.onLine,
    () => true,
  );
  const filaJson = useSyncExternalStore(
    assinarFila,
    () => JSON.stringify(lerFila(usuario)),
    () => "[]",
  );
  const fila = JSON.parse(filaJson) as ItemFila[];
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);

  const enviar = useCallback(async () => {
    if (ocupado.current || !navigator.onLine) return;
    const itens = lerFila(usuario);
    if (!itens.length) return;
    ocupado.current = true;
    setEnviando(true);
    let enviados = 0;
    let jaEstavam = 0;
    const problemas: string[] = [];
    for (const item of itens) {
      try {
        const r = await criarLancamento({ ...item.dados, confirmarDuplicata: !item.talvezEnviado });
        if (r.ok) enviados++;
        else if ("duplicata" in r)
          jaEstavam++; // chegou ao servidor antes de a conexão cair
        else problemas.push(`${item.resumo}: ${r.erro}`);
        if (r.ok || "duplicata" in r || !("erro" in r && /sess[aã]o/i.test(r.erro))) tirarDaFila(usuario, item.id);
      } catch (e) {
        if (ehErroDeRede(e)) break; // caiu de novo: tenta na próxima vez
        problemas.push(item.resumo);
        tirarDaFila(usuario, item.id);
      }
    }
    ocupado.current = false;
    setEnviando(false);
    if (enviados || jaEstavam) {
      router.refresh();
      toast({ mensagem: enviados === 1 ? "1 lançamento guardado foi enviado" : `${enviados + jaEstavam} lançamentos guardados foram enviados` });
    }
    if (problemas.length) toast({ mensagem: `Não deu para enviar: ${problemas.join("; ")}`, tipo: "erro", duracao: 9000 });
  }, [usuario, router, toast]);

  // Ao abrir o app e quando a internet volta.
  useEffect(() => {
    const t = setTimeout(() => void enviar(), 1500); // deixa a tela carregar antes
    window.addEventListener("online", enviar);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", enviar);
    };
  }, [enviar]);

  // Contador no ícone do app instalado: contas vencidas e o que espera aprovação. Zerou, o número some.
  const atencao = dados.contagens.vencidos + dados.contagens.revisao;
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (atencao > 0 ? nav.setAppBadge(atencao) : nav.clearAppBadge?.())?.catch(() => {});
  }, [atencao]);

  // Service worker: páginas abrem sem internet e as notificações chegam. Só no site publicado.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  if (online && !fila.length) return null;
  return (
    <div role="status" className={`mb-4 flex items-center gap-3 rounded-xl px-4 py-2.5 text-[13.5px] ${online ? "bg-marca-suave" : "bg-alerta-suave"}`}>
      {online ? <CloudUpload className="text-marca size-4 shrink-0" aria-hidden /> : <WifiOff className="text-alerta size-4 shrink-0" aria-hidden />}
      <span className="min-w-0 flex-1">
        {online ? (
          <>
            {fila.length} {fila.length === 1 ? "lançamento guardado" : "lançamentos guardados"} para enviar.
          </>
        ) : (
          <>
            Sem internet. O que você lançar fica guardado no aparelho
            {fila.length ? ` (${fila.length} ${fila.length === 1 ? "guardado" : "guardados"})` : ""} e é enviado quando a conexão voltar.
          </>
        )}
      </span>
      {online && fila.length > 0 && (
        <button type="button" className="btn btn-secundario btn-sm shrink-0" disabled={enviando} onClick={() => void enviar()}>
          {enviando ? "Enviando…" : "Enviar agora"}
        </button>
      )}
    </div>
  );
}
