"use client";

import { useActionState, useEffect, useState } from "react";
import { entrarComSenha } from "@/app/acoes-sessao";
import { CampoSenha } from "./CampoSenha";

export function FormEntrar({ aoErrar }: { aoErrar: () => void }) {
  const [estado, acao, enviando] = useActionState(entrarComSenha, null);
  const [usuario, setUsuario] = useState("");

  useEffect(() => {
    if (estado && !estado.ok) aoErrar();
  }, [estado, aoErrar]);

  return (
    <form action={acao} className="acesso-form">
      <div className="acesso-campo">
        <label htmlFor="usuario">Usuário</label>
        <input
          id="usuario"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          required
        />
      </div>
      <div className="acesso-campo">
        <label htmlFor="senha">Senha</label>
        <CampoSenha id="senha" autoComplete="current-password" required />
      </div>

      {estado && !estado.ok && (
        <p role="alert" className="acesso-erro">
          {estado.mensagem}
        </p>
      )}
      <button className="acesso-botao" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
      <details className="acesso-ajuda">
        <summary>Esqueci a senha</summary>
        <p>O Saldo não pede e-mail no cadastro, por isso não tem para onde enviar uma senha nova. Veja se o navegador ou o celular guardou a sua.</p>
      </details>
    </form>
  );
}
