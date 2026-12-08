"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import { enviarLinkMagico } from "../acoes";

export function FormEntrar() {
  const [estado, acao, enviando] = useActionState(enviarLinkMagico, null);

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
    <form action={acao} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Seu e-mail</span>
        <input
          className="campo"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="voce@email.com"
          required
        />
      </label>
      {estado && !estado.ok && <p role="alert" className="text-sm text-perigo">{estado.mensagem}</p>}
      <button className="btn btn-primario w-full" disabled={enviando}>
        {enviando ? "Enviando…" : "Receber link de acesso"}
      </button>
    </form>
  );
}
