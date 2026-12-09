"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, Mail } from "lucide-react";
import { entrarComSenha } from "../acoes";

type Modo = "entrar" | "criar" | "esqueci";

const BOTAO: Record<Modo, [string, string]> = {
  entrar: ["Entrar", "Entrando…"],
  criar: ["Criar conta", "Criando…"],
  esqueci: ["Enviar link para criar senha", "Enviando…"],
};

export function FormEntrar() {
  const [modo, setModo] = useState<Modo>("entrar");
  const [verSenha, setVerSenha] = useState(false);
  const [estado, acao, enviando] = useActionState(entrarComSenha, null);
  const [email, setEmail] = useState("");
  // Mostra o erro só no modo em que ele aconteceu (some ao trocar de aba).
  const [modoEnviado, setModoEnviado] = useState<Modo | null>(null);

  if (estado?.ok) {
    return (
      <div role="status" className="space-y-2 rounded-2xl bg-marca-suave p-5">
        <Mail className="size-6 text-marca" />
        <p className="font-medium">Confira seu e-mail</p>
        <p className="text-sm text-texto-2">{estado.mensagem}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {modo !== "esqueci" && (
        <div role="tablist" aria-label="Acesso" className="grid grid-cols-2 gap-1 rounded-xl bg-superficie-2 p-1">
          {(["entrar", "criar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={modo === m}
              onClick={() => setModo(m)}
              className={`rounded-lg py-2 text-sm font-medium transition-colors ${
                modo === m ? "bg-superficie text-texto shadow-sm" : "text-texto-2 hover:text-texto"
              }`}
            >
              {m === "entrar" ? "Entrar" : "Criar conta"}
            </button>
          ))}
        </div>
      )}

      {modo === "esqueci" && (
        <div className="space-y-1">
          <p className="font-medium">Criar ou recuperar senha</p>
          <p className="text-sm text-texto-2">
            Enviamos um link para o seu e-mail. Ao abrir, você escolhe a nova senha. Use isto também se você entrava antes por link.
          </p>
        </div>
      )}

      <form action={acao} onSubmit={() => setModoEnviado(modo)} className="space-y-3">
        <input type="hidden" name="modo" value={modo} />
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">E-mail</span>
          <input
            className="campo"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="voce@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        {modo !== "esqueci" && (
          <label className="block space-y-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium">
              Senha
              {modo === "entrar" && (
                <button type="button" onClick={() => setModo("esqueci")} className="text-xs font-normal text-marca hover:underline">
                  Esqueci a senha
                </button>
              )}
            </span>
            <span className="relative block">
              <input
                className="campo pr-11"
                type={verSenha ? "text" : "password"}
                name="senha"
                autoComplete={modo === "criar" ? "new-password" : "current-password"}
                minLength={modo === "criar" ? 8 : undefined}
                placeholder={modo === "criar" ? "Mínimo de 8 caracteres" : "Sua senha"}
                required
              />
              <button
                type="button"
                onClick={() => setVerSenha((v) => !v)}
                aria-label={verSenha ? "Esconder senha" : "Mostrar senha"}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-texto-3 hover:text-texto"
              >
                {verSenha ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </label>
        )}

        {estado && !estado.ok && modoEnviado === modo && <p role="alert" className="text-sm text-perigo">{estado.mensagem}</p>}

        <button className="btn btn-primario w-full" disabled={enviando}>
          {enviando ? BOTAO[modo][1] : BOTAO[modo][0]}
        </button>

        {modo === "esqueci" && (
          <button type="button" onClick={() => setModo("entrar")} className="w-full text-center text-sm text-texto-2 hover:text-texto">
            Voltar para entrar
          </button>
        )}
      </form>
    </div>
  );
}
