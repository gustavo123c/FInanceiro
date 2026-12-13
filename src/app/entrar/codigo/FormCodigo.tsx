"use client";

import { useActionState } from "react";
import { verificarCodigoLogin } from "@/app/acoes-seguranca";

export function FormCodigo() {
  const [estado, acao, enviando] = useActionState(verificarCodigoLogin, null);
  return (
    <form action={acao} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Código</span>
        <input
          className="campo valor text-center text-[24px] tracking-[0.4em]"
          name="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          placeholder="000000"
          autoFocus
          required
        />
      </label>
      {estado && !estado.ok && (
        <p role="alert" className="text-perigo text-sm">
          {estado.mensagem}
        </p>
      )}
      <button className="btn btn-primario w-full" disabled={enviando}>
        {enviando ? "Conferindo…" : "Entrar"}
      </button>
    </form>
  );
}
