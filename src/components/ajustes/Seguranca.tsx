"use client";

import { useState, useTransition } from "react";
import { Bell, LogOut, ShieldCheck, ShieldOff } from "lucide-react";
import { confirmarDuasEtapas, desativarDuasEtapas, iniciarDuasEtapas, sairDeTodos } from "@/app/acoes-seguranca";
import { useApp } from "@/components/app/contexto";
import { Secao } from "./comum";
import { semQueda } from "@/lib/acao-cliente";

type Etapa = { tipo: "parado" } | { tipo: "lendo"; id: string; qr: string; segredo: string } | { tipo: "desligando" };

export function SecaoSeguranca({ duasEtapas }: { duasEtapas: boolean }) {
  const { toast } = useApp();
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "parado" });
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const comecar = () =>
    iniciar(async () => {
      setErro(null);
      const r = await semQueda(() => iniciarDuasEtapas());
      if (r.ok) setEtapa({ tipo: "lendo", id: r.id, qr: r.qr, segredo: r.segredo });
      else toast({ mensagem: r.erro, tipo: "erro" });
    });

  const confirmar = () =>
    iniciar(async () => {
      const r = etapa.tipo === "lendo" ? await semQueda(() => confirmarDuasEtapas(etapa.id, codigo)) : await semQueda(() => desativarDuasEtapas(codigo));
      if (!r.ok) return setErro(r.erro);
      toast({ mensagem: etapa.tipo === "lendo" ? "Verificação em duas etapas ativada" : "Verificação em duas etapas desativada" });
      setEtapa({ tipo: "parado" });
      setCodigo("");
      setErro(null);
    });

  const campoCodigo = (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        confirmar();
      }}
    >
      <label className="block">
        <span className="rotulo">Código de 6 números do app</span>
        <input
          className="campo valor mt-1 w-40 text-center tracking-[0.3em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          placeholder="000000"
          autoFocus
        />
      </label>
      <button className="btn btn-primario" disabled={pendente || codigo.replace(/\D/g, "").length !== 6}>
        {pendente ? "Conferindo…" : etapa.tipo === "lendo" ? "Ativar" : "Desativar"}
      </button>
      <button
        type="button"
        className="btn btn-fantasma"
        onClick={() => {
          setEtapa({ tipo: "parado" });
          setCodigo("");
          setErro(null);
        }}
      >
        Cancelar
      </button>
      {erro && (
        <p role="alert" className="text-perigo w-full text-sm">
          {erro}
        </p>
      )}
    </form>
  );

  return (
    <Secao id="seguranca" titulo="Segurança" descricao="Proteja a conta mesmo que alguém descubra sua senha.">
      <div className="space-y-5">
        <div>
          <p className="flex items-center gap-2 font-medium">
            {duasEtapas ? <ShieldCheck className="text-entrada size-4" aria-hidden /> : <ShieldOff className="text-texto-3 size-4" aria-hidden />}
            Verificação em duas etapas
            <span className={`selo ${duasEtapas ? "text-entrada" : ""}`}>{duasEtapas ? "Ativa" : "Desligada"}</span>
          </p>
          <p className="text-texto-2 mt-1 text-[13px]">
            Depois da senha, o site pede um código de 6 números que muda a cada 30 segundos, gerado por um app no seu celular (Google Authenticator, Microsoft
            Authenticator ou o app de senhas do iPhone). Sem o celular, ninguém entra.
          </p>

          {etapa.tipo === "parado" &&
            (duasEtapas ? (
              <button type="button" className="btn btn-secundario mt-3" onClick={() => setEtapa({ tipo: "desligando" })}>
                Desativar
              </button>
            ) : (
              <button type="button" className="btn btn-primario mt-3" onClick={comecar} disabled={pendente}>
                <ShieldCheck className="size-4" aria-hidden /> {pendente ? "Preparando…" : "Ativar"}
              </button>
            ))}

          {etapa.tipo === "lendo" && (
            <div className="bg-superficie-2 mt-3 rounded-xl p-4">
              <ol className="text-texto-2 list-decimal space-y-1 pl-5 text-[13px]">
                <li>No app autenticador, toque em “+” e escolha ler QR Code.</li>
                <li>Aponte a câmera para o código abaixo.</li>
                <li>Digite o número de 6 dígitos que aparecer para o Saldo.</li>
              </ol>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- QR gerado pelo Supabase como data URL */}
                <img src={etapa.qr} alt="QR Code para o app autenticador" className="size-44 rounded-lg bg-white p-2" />
                <div className="min-w-0 text-[13px]">
                  <p className="text-texto-2">Não dá para ler? Digite esta chave no app:</p>
                  <p className="valor mt-1 font-mono text-[13px] break-all select-all">{etapa.segredo}</p>
                </div>
              </div>
              {campoCodigo}
            </div>
          )}

          {etapa.tipo === "desligando" && (
            <div className="bg-superficie-2 mt-3 rounded-xl p-4">
              <p className="text-texto-2 text-[13px]">Para desligar, confirme com um código do app.</p>
              {campoCodigo}
            </div>
          )}
        </div>

        <div>
          <p className="flex items-center gap-2 font-medium">
            <Bell className="text-marca size-4" aria-hidden /> Aviso de novo acesso
          </p>
          <p className="text-texto-2 mt-1 text-[13px]">
            Toda vez que alguém entrar na sua conta, chega uma notificação nos aparelhos com notificações ligadas (veja{" "}
            <a href="#notificacoes" className="text-marca underline-offset-2 hover:underline">
              Notificações
            </a>
            ), dizendo de onde e a que horas.
          </p>
        </div>

        <div>
          <p className="flex items-center gap-2 font-medium">
            <LogOut className="text-perigo size-4" aria-hidden /> Sair de todos os aparelhos
          </p>
          <p className="text-texto-2 mt-1 text-[13px]">Desconecta a conta em todo lugar, inclusive aqui. Use se perdeu o celular ou viu um acesso estranho.</p>
          <form
            action={sairDeTodos}
            onSubmit={(e) => {
              if (!confirm("Sair da conta em todos os aparelhos, inclusive neste?")) e.preventDefault();
            }}
          >
            <button className="btn btn-secundario text-perigo mt-3">Sair de todos os aparelhos</button>
          </form>
        </div>
      </div>
    </Secao>
  );
}
