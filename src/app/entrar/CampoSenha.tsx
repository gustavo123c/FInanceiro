"use client";

import { useState, type InputHTMLAttributes } from "react";

/** Campo de senha com o botão de mostrar. */
export function CampoSenha(props: InputHTMLAttributes<HTMLInputElement>) {
  const [ver, setVer] = useState(false);
  return (
    <span className="acesso-senha">
      <input {...props} type={ver ? "text" : "password"} name="senha" />
      <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? "Esconder senha" : "Mostrar senha"}>
        {ver ? "Esconder" : "Mostrar"}
      </button>
    </span>
  );
}
