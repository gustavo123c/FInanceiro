"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, WifiOff } from "lucide-react";
import { criarLancamento } from "@/app/acoes-lancamentos";
import { telaAntiga } from "@/lib/acao-cliente";
import { assinarFila, ehErroDeRede, envioDaFila, lerFila, limparSeMudouDePessoa, marcarErroNaFila, tirarDaFila, type ItemFila } from "@/lib/fila-offline";
import { useApp } from "./contexto";

const assinarRede = (aviso: () => void) => {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
};

/** Uma aba envia por vez (o banco também recusa o mesmo envio repetido). */
async function comTrava(f: () => Promise<void>) {
  if (!navigator.locks) return f();
  await navigator.locks.request("saldo-fila", { ifAvailable: true }, async (trava) => {
    if (trava) await f();
  });
}

/** Liga o modo offline (service worker), mostra quando está sem internet e envia o que ficou guardado. */
export function Conexao() {
  const { dados, toast } = useApp();
  const router = useRouter();
  const usuario = dados.perfil.id;
  const empresa = dados.empresa.id;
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

  useEffect(() => void limparSeMudouDePessoa(`${usuario}:${empresa}`), [usuario, empresa]);

  const enviar = useCallback(async () => {
    if (ocupado.current || !navigator.onLine) return;
    ocupado.current = true;
    let enviados = 0;
    const recusados: string[] = [];
    try {
      await comTrava(async () => {
        const itens = lerFila(usuario).filter((i) => !i.dados.empresaId || i.dados.empresaId === empresa);
        if (itens.length) setEnviando(true);
        for (const item of itens) {
          let erro: string;
          try {
            const r = await criarLancamento(envioDaFila(item));
            if (r.ok || "duplicata" in r) {
              // Duplicata: chegou ao servidor antes de a conexão cair.
              tirarDaFila(usuario, item.id);
              enviados++;
              continue;
            }
            erro = r.erro;
          } catch (e) {
            if (ehErroDeRede(e) || telaAntiga(e)) break; // caiu de novo, ou a tela é antiga: tenta na próxima vez
            erro = "O site não respondeu como devia.";
          }
          // Nunca descarta sozinho: fica guardado, com o motivo, até a pessoa decidir.
          if (item.erro !== erro) recusados.push(item.resumo);
          marcarErroNaFila(usuario, item.id, erro);
        }
      });
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
    if (enviados) {
      router.refresh();
      toast({ mensagem: enviados === 1 ? "1 lançamento guardado foi enviado" : `${enviados} lançamentos guardados foram enviados` });
    }
    if (recusados.length) {
      toast({ mensagem: `Não deu para enviar: ${recusados.join("; ")}. Continua guardado: veja o motivo no alto da tela.`, tipo: "erro", duracao: 9000 });
    }
  }, [usuario, empresa, router, toast]);

  // Ao abrir o app e quando a internet volta.
  useEffect(() => {
    const t = setTimeout(() => void enviar(), 1500); // deixa a tela carregar antes
    const voltou = () => void enviar();
    window.addEventListener("online", voltou);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", voltou);
    };
  }, [enviar]);

  // O app fica dias em segundo plano no celular. Ao voltar depois de um tempo, busca os dados de novo;
  // se saiu versão nova do site, o Next troca a página inteira. Com algo aberto ou sendo digitado, não mexe.
  useEffect(() => {
    let saiu = 0;
    const mudou = () => {
      if (document.hidden) {
        saiu = Date.now();
        return;
      }
      const tempo = saiu ? Date.now() - saiu : 0;
      // Telas em que há trabalho feito e ainda não salvo.
      if (/^\/(adicionar|ajustes|conciliacao|contas\/)/.test(window.location.pathname)) return;
      const ocupada = document.querySelector('[role="dialog"], dialog[open]') || document.activeElement?.matches("input, textarea, select, [contenteditable]");
      if (tempo > 5 * 60_000 && navigator.onLine && !ocupada) router.refresh();
    };
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, [router]);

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
  const deOutra = (i: ItemFila) => !!i.dados.empresaId && i.dados.empresaId !== empresa;
  const parados = fila.filter((i) => i.erro || deOutra(i));
  const daqui = fila.filter((i) => !deOutra(i));
  return (
    <div className={`mb-4 rounded-xl px-4 py-2.5 text-[13.5px] ${online ? "bg-marca-suave" : "bg-alerta-suave"}`}>
      <div role="status" className="flex items-center gap-3">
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
        {online && daqui.length > 0 && (
          <button type="button" className="btn btn-secundario btn-sm shrink-0" disabled={enviando} onClick={() => void enviar()}>
            {enviando ? "Enviando…" : parados.length ? "Tentar de novo" : "Enviar agora"}
          </button>
        )}
      </div>
      {parados.length > 0 && (
        <ul className="border-borda mt-2 space-y-1 border-t pt-2">
          {parados.map((i) => (
            <li key={i.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 break-words">
                <b className="font-medium">{i.resumo}</b>
                <span className="text-texto-2">
                  : {deOutra(i) ? `é da empresa ${i.empresaNome ?? "que estava aberta"}. Abra essa empresa para enviar.` : i.erro}
                </span>
              </span>
              <button
                type="button"
                className="btn btn-fantasma btn-sm shrink-0"
                disabled={enviando}
                onClick={() => {
                  if (confirm(`Descartar “${i.resumo}”? Ele não foi salvo e não dá para recuperar.`)) tirarDaFila(usuario, i.id);
                }}
              >
                Descartar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
