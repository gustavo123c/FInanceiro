"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { entrarComSenha } from "../acoes";

export function FormEntrar() {
  const [verSenha, setVerSenha] = useState(false);
  const [estado, acao, enviando] = useActionState(entrarComSenha, null);
  const [usuario, setUsuario] = useState("");

  return (
    <form action={acao} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Usuário</span>
        <input
          className="campo"
          type="text"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          required
        />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Senha</span>
        <span className="relative block">
          <input
            className="campo pr-11"
            type={verSenha ? "text" : "password"}
            name="senha"
            autoComplete="current-password"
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

      {estado && !estado.ok && <p role="alert" className="text-sm text-perigo">{estado.mensagem}</p>}

      <button className="btn btn-primario w-full" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
