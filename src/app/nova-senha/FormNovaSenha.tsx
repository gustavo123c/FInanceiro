"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { definirSenha } from "../acoes";

export function FormNovaSenha() {
  const [estado, acao, salvando] = useActionState(definirSenha, null);
  const [ver, setVer] = useState(false);
  const tipo = ver ? "text" : "password";

  return (
    <form action={acao} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Nova senha</span>
        <span className="relative block">
          <input className="campo pr-11" type={tipo} name="senha" autoComplete="new-password" minLength={8} placeholder="Mínimo de 8 caracteres" required />
          <button
            type="button"
            onClick={() => setVer((v) => !v)}
            aria-label={ver ? "Esconder senha" : "Mostrar senha"}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-texto-3 hover:text-texto"
          >
            {ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Repita a senha</span>
        <input className="campo" type={tipo} name="confirmacao" autoComplete="new-password" minLength={8} required />
      </label>
      {estado && !estado.ok && <p role="alert" className="text-sm text-perigo">{estado.mensagem}</p>}
      <button className="btn btn-primario w-full" disabled={salvando}>
        {salvando ? "Salvando…" : "Salvar senha"}
      </button>
      <Link href="/" className="block text-center text-sm text-texto-2 hover:text-texto">
        Agora não
      </Link>
    </form>
  );
}
