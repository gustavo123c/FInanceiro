"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { criarConta } from "@/app/acoes-sessao";
import { PADRAO_USUARIO } from "@/lib/login";
import { forcaSenha } from "@/lib/senha";
import { CampoSenha } from "./CampoSenha";

const COR_FORCA = ["", "var(--perigo)", "var(--alerta)", "var(--marca)", "var(--entrada)"];

export function FormCriar({ aoErrar, aoNomear }: { aoErrar: () => void; aoNomear: (nome: string) => void }) {
  const [estado, acao, enviando] = useActionState(criarConta, null);
  const [nome, setNome] = useState("");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [cobrar, setCobrar] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (estado && !estado.ok) aoErrar();
  }, [estado, aoErrar]);

  const forca = forcaSenha(senha, usuario);
  const usuarioRuim = !PADRAO_USUARIO.test(usuario);
  const senhaRuim = forca.nivel < 2;

  // O botão nunca fica apagado sem explicação: quem clica cedo vê o que falta e o cursor vai para lá.
  const conferir = (e: FormEvent) => {
    if (!usuarioRuim && !senhaRuim) return;
    e.preventDefault();
    setCobrar(true);
    formulario.current?.querySelector<HTMLInputElement>(usuarioRuim ? "#novo-usuario" : "#nova-senha")?.focus();
  };

  return (
    <form ref={formulario} action={acao} onSubmit={conferir} noValidate className="acesso-form">
      <div className="acesso-campo">
        <label htmlFor="nome">
          Seu nome <span>opcional</span>
        </label>
        <input
          id="nome"
          name="nome"
          autoComplete="given-name"
          maxLength={60}
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            aoNomear(e.target.value);
          }}
        />
      </div>

      <div className="acesso-campo">
        <label htmlFor="novo-usuario">Usuário</label>
        <input
          id="novo-usuario"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          placeholder="ana.lima"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value.toLowerCase().replace(/\s+/g, ""))}
          aria-describedby="dica-usuario"
          aria-invalid={cobrar && usuarioRuim}
          required
        />
        <p id="dica-usuario" data-erro={cobrar && usuarioRuim ? "" : undefined}>
          {usuario && usuarioRuim
            ? "De 3 a 40 caracteres: letras minúsculas, números, ponto, hífen ou _"
            : cobrar && usuarioRuim
              ? "Escolha um usuário."
              : "É com ele que você entra."}
        </p>
      </div>

      <div className="acesso-campo">
        <label htmlFor="nova-senha">Senha</label>
        <CampoSenha
          id="nova-senha"
          autoComplete="new-password"
          maxLength={72}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          aria-describedby="dica-senha aviso-senha"
          aria-invalid={cobrar && senhaRuim}
          required
        />
        <span className="acesso-forca" style={{ "--parte": forca.nivel / 4, background: COR_FORCA[forca.nivel] } as React.CSSProperties} aria-hidden />
        <p id="dica-senha" aria-live="polite" data-erro={cobrar && senhaRuim ? "" : undefined}>
          {forca.rotulo || "Pelo menos 8 caracteres."}
        </p>
      </div>

      <p id="aviso-senha" className="acesso-aviso">
        Guarde bem a senha. Como não pedimos e-mail, não dá para recuperar.
      </p>

      {estado && !estado.ok && (
        <p role="alert" className="acesso-erro">
          {estado.mensagem}
        </p>
      )}
      <button className="acesso-botao" disabled={enviando}>
        {enviando ? "Criando sua conta…" : "Criar conta grátis"}
      </button>
    </form>
  );
}
