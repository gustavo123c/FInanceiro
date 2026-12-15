"use client";

import { useActionState, useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, Loader2, UserRound } from "lucide-react";
import { entrarComSenha } from "../acoes";
import { Campo } from "./Campo";

export function FormEntrar({ aoErrar }: { aoErrar: () => void }) {
  const [verSenha, setVerSenha] = useState(false);
  const [estado, acao, enviando] = useActionState(entrarComSenha, null);
  const [usuario, setUsuario] = useState("");

  useEffect(() => {
    if (estado && !estado.ok) aoErrar();
  }, [estado, aoErrar]);

  return (
    <form action={acao} className="login-form space-y-4">
      <Campo rotulo="Usuário" icone={UserRound}>
        <input
          className="campo login-input"
          type="text"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="seu.usuario"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          required
        />
      </Campo>

      <Campo
        rotulo="Senha"
        icone={KeyRound}
        direita={
          <button
            type="button"
            onClick={() => setVerSenha((v) => !v)}
            aria-label={verSenha ? "Esconder senha" : "Mostrar senha"}
            className="text-texto-3 hover:text-texto grid h-full w-11 place-items-center"
          >
            {verSenha ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        }
      >
        <input
          className="campo login-input pr-11"
          type={verSenha ? "text" : "password"}
          name="senha"
          autoComplete="current-password"
          placeholder="••••••••"
          required
        />
      </Campo>

      {estado && !estado.ok && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-xl px-3 py-2.5 text-sm">
          {estado.mensagem}
        </p>
      )}

      <button className="login-botao" disabled={enviando}>
        {enviando ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Entrando…
          </>
        ) : (
          <>
            Entrar <ArrowRight className="size-4" />
          </>
        )}
      </button>
    </form>
  );
}
