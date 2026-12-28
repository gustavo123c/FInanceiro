"use client";

import { useState, useTransition } from "react";
import { Bell, Copy, Download, LogOut, ShieldCheck, ShieldOff } from "lucide-react";
import { confirmarDuasEtapas, desativarDuasEtapas, gerarCodigosRecuperacao, iniciarDuasEtapas, sairDeTodos } from "@/app/acoes-seguranca";
import { useApp } from "@/components/app/contexto";
import { Secao } from "./comum";
import { semQueda } from "@/lib/acao-cliente";
import { limparPaginasOffline } from "@/lib/fila-offline";

type Etapa =
  | { tipo: "parado" }
  | { tipo: "lendo"; id: string; qr: string; segredo: string }
  | { tipo: "senha" }
  | { tipo: "desligando" }
  | { tipo: "gerando" }
  | { tipo: "codigos"; codigos: string[] };

/** Aparece uma vez só: o banco guarda apenas o resumo dos códigos. */
function CodigosRecuperacao({ codigos, onGuardei }: { codigos: string[]; onGuardei: () => void }) {
  const { toast } = useApp();
  const texto = `Códigos de recuperação do Saldo\nCada lista vale até ser usada ou trocada. Um código só desliga as duas etapas.\n\n${codigos.join("\n")}\n`;
  return (
    <div className="border-borda mt-3 border-t pt-4">
      <p className="font-medium">Guarde estes códigos agora</p>
      <p className="text-texto-2 mt-1 text-[13px]">
        Se você perder o celular, um deles permite entrar. Eles não aparecem de novo. Guarde fora do celular: no computador ou em um papel.
      </p>
      <ul className="valor mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[15px] select-all">
        {codigos.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secundario"
          onClick={() =>
            void navigator.clipboard.writeText(texto).then(
              () => toast({ mensagem: "Códigos copiados" }),
              () => toast({ mensagem: "Não foi possível copiar. Selecione os códigos ou baixe o arquivo.", tipo: "erro" }),
            )
          }
        >
          <Copy className="size-4" aria-hidden /> Copiar
        </button>
        <a className="btn btn-secundario" download="saldo-codigos-de-recuperacao.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(texto)}`}>
          <Download className="size-4" aria-hidden /> Baixar
        </a>
        <button type="button" className="btn btn-primario" onClick={onGuardei}>
          Já guardei
        </button>
      </div>
    </div>
  );
}

type Props = { duasEtapas: boolean; temCodigos: boolean; recuperada: boolean; pedirSenha: boolean };

export function SecaoSeguranca({ duasEtapas, temCodigos, recuperada, pedirSenha }: Props) {
  const { toast } = useApp();
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "parado" });
  const [codigo, setCodigo] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const comecar = () =>
    iniciar(async () => {
      setErro(null);
      const r = await semQueda(() => iniciarDuasEtapas(senha));
      if (!r.ok) return pedirSenha ? setErro(r.erro) : toast({ mensagem: r.erro, tipo: "erro" });
      setSenha("");
      setEtapa({ tipo: "lendo", id: r.id, qr: r.qr, segredo: r.segredo });
    });

  const confirmar = () =>
    iniciar(async () => {
      if (etapa.tipo === "lendo") {
        const r = await semQueda(() => confirmarDuasEtapas(etapa.id, codigo));
        if (!r.ok) return setErro(r.erro);
        toast({ mensagem: "Verificação em duas etapas ativada" });
        setEtapa(r.codigos.length ? { tipo: "codigos", codigos: r.codigos } : { tipo: "parado" });
      } else if (etapa.tipo === "gerando") {
        const r = await semQueda(() => gerarCodigosRecuperacao(codigo));
        if (!r.ok) return setErro(r.erro);
        setEtapa({ tipo: "codigos", codigos: r.codigos });
      } else {
        const r = await semQueda(() => desativarDuasEtapas(codigo));
        if (!r.ok) return setErro(r.erro);
        toast({ mensagem: "Verificação em duas etapas desativada" });
        setEtapa({ tipo: "parado" });
      }
      setCodigo("");
      setErro(null);
    });

  const cancelar = () => {
    setEtapa({ tipo: "parado" });
    setCodigo("");
    setSenha("");
    setErro(null);
  };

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
        {pendente ? "Conferindo…" : ({ lendo: "Ativar", gerando: "Gerar" }[etapa.tipo as string] ?? "Desativar")}
      </button>
      <button type="button" className="btn btn-fantasma" onClick={cancelar}>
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
    <Secao id="seguranca" titulo="Segurança" aberta={recuperada} descricao="Proteja a conta mesmo que alguém descubra sua senha.">
      <div className="space-y-5">
        {recuperada && !duasEtapas && (
          <p role="status" className="bg-alerta-suave rounded-lg px-3 py-2 text-[13px]">
            Você entrou com um código de recuperação, e as duas etapas foram desligadas. Ative de novo com o app no celular novo.
          </p>
        )}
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
              <>
                {!temCodigos && (
                  <p role="status" className="text-alerta mt-2 text-[13px]">
                    Você ainda não tem códigos de recuperação. Sem eles, perder o celular é perder a conta.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={`btn ${temCodigos ? "btn-secundario" : "btn-primario"}`} onClick={() => setEtapa({ tipo: "gerando" })}>
                    {temCodigos ? "Gerar códigos novos" : "Gerar códigos de recuperação"}
                  </button>
                  <button type="button" className="btn btn-secundario" onClick={() => setEtapa({ tipo: "desligando" })}>
                    Desativar
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primario mt-3"
                onClick={() => (pedirSenha ? setEtapa({ tipo: "senha" }) : comecar())}
                disabled={pendente}
              >
                <ShieldCheck className="size-4" aria-hidden /> {pendente ? "Preparando…" : "Ativar"}
              </button>
            ))}

          {etapa.tipo === "senha" && (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                comecar();
              }}
            >
              <label className="block">
                <span className="rotulo">Sua senha atual</span>
                <input
                  className="campo mt-1 w-60"
                  type="password"
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  autoFocus
                />
              </label>
              <button className="btn btn-primario" disabled={pendente || !senha}>
                {pendente ? "Conferindo…" : "Continuar"}
              </button>
              <button type="button" className="btn btn-fantasma" onClick={cancelar}>
                Cancelar
              </button>
              {erro && (
                <p role="alert" className="text-perigo w-full text-sm">
                  {erro}
                </p>
              )}
            </form>
          )}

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

          {etapa.tipo === "codigos" && <CodigosRecuperacao codigos={etapa.codigos} onGuardei={() => setEtapa({ tipo: "parado" })} />}

          {etapa.tipo === "gerando" && (
            <div className="bg-superficie-2 mt-3 rounded-xl p-4">
              <p className="text-texto-2 text-[13px]">Confirme com um código do app.{temCodigos && " Os códigos que você guardou antes deixam de valer."}</p>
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
            <a href="#notificacoes" className="text-marca underline underline-offset-2">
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
              if (!confirm("Sair da conta em todos os aparelhos, inclusive neste?")) return e.preventDefault();
              void limparPaginasOffline();
            }}
          >
            <button className="btn btn-secundario text-perigo mt-3">Sair de todos os aparelhos</button>
          </form>
        </div>
      </div>
    </Secao>
  );
}
