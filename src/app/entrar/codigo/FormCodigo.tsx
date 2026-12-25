"use client";

import { useActionState, useState } from "react";
import { entrarComRecuperacao, verificarCodigoLogin } from "@/app/acoes-seguranca";

/** O código do app autenticador ou, sem o celular, um código de recuperação. */
export function FormCodigo() {
  const [semCelular, setSemCelular] = useState(false);
  return (
    <div className="space-y-4">
      <Formulario key={String(semCelular)} semCelular={semCelular} />
      <button type="button" className="text-texto-2 hover:text-texto min-h-11 w-full text-center text-[14px]" onClick={() => setSemCelular(!semCelular)}>
        {semCelular ? "Usar o app autenticador" : "Estou sem o celular"}
      </button>
    </div>
  );
}

function Formulario({ semCelular }: { semCelular: boolean }) {
  const [estado, acao, enviando] = useActionState(semCelular ? entrarComRecuperacao : verificarCodigoLogin, null);
  return (
    <form action={acao} className="space-y-3">
      <label className="block space-y-1.5">
        <span className="text-[14px] font-medium">{semCelular ? "Código de recuperação" : "Código"}</span>
        {semCelular ? (
          <input
            className="campo valor text-center text-[18px]"
            name="codigo"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            placeholder="ab12-cd34-ef56"
            autoFocus
            required
          />
        ) : (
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
        )}
      </label>
      {semCelular && (
        <p className="text-texto-2 text-[13px]">
          É um dos 8 códigos que você guardou ao ativar as duas etapas. Ele desliga a verificação e desconecta os outros aparelhos; depois, ative de novo em
          Ajustes.
        </p>
      )}
      {estado && !estado.ok && (
        <p role="alert" className="text-perigo text-[14px]">
          {estado.mensagem}
        </p>
      )}
      <button className="btn btn-primario w-full" disabled={enviando}>
        {enviando ? "Conferindo…" : "Entrar"}
      </button>
    </form>
  );
}
