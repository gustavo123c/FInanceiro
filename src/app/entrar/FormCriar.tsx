"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, Loader2, Smile, Sparkles, UserRound } from "lucide-react";
import { criarConta } from "../acoes";
import { PADRAO_USUARIO } from "@/lib/login";
import { forcaSenha } from "@/lib/senha";
import { Campo } from "./Campo";

const COR_FORCA = ["var(--superficie-3)", "var(--perigo)", "var(--alerta)", "var(--marca)", "var(--entrada)"];

export function FormCriar({ aoErrar }: { aoErrar: () => void }) {
  const [estado, acao, enviando] = useActionState(criarConta, null);
  const [nome, setNome] = useState("");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);

  useEffect(() => {
    if (estado && !estado.ok) aoErrar();
  }, [estado, aoErrar]);

  const usuarioOk = PADRAO_USUARIO.test(usuario);
  const forca = forcaSenha(senha, usuario);
  const pronto = usuarioOk && forca.nivel >= 2;

  return (
    <form action={acao} className="login-form space-y-4">
      <Campo rotulo="Como quer ser chamado?" icone={Smile}>
        <input
          className="campo login-input"
          type="text"
          name="nome"
          autoComplete="given-name"
          maxLength={60}
          placeholder="Seu nome (opcional)"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
      </Campo>

      <Campo
        rotulo="Usuário"
        icone={UserRound}
        direita={
          usuarioOk ? (
            <span className="text-entrada grid w-11 place-items-center" aria-hidden>
              <Check className="size-4" />
            </span>
          ) : undefined
        }
        dica={
          <span className="text-texto-3 block text-xs">
            {usuario && !usuarioOk ? "De 3 a 40 caracteres: letras minúsculas, números, ponto, hífen ou _" : "É com ele que você vai entrar. Sem e-mail."}
          </span>
        }
      >
        <input
          className="campo login-input pr-11"
          type="text"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          placeholder="ex.: ana.lima"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value.toLowerCase().replace(/\s+/g, ""))}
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
        dica={
          <span className="block space-y-1.5 pt-0.5" aria-live="polite">
            <span className="flex gap-1" aria-hidden>
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className="login-forca h-1 flex-1 rounded-full"
                  data-on={i <= forca.nivel ? "" : undefined}
                  style={{ background: i <= forca.nivel ? COR_FORCA[forca.nivel] : "var(--superficie-3)" }}
                />
              ))}
            </span>
            <span className="text-texto-3 block text-xs">{forca.rotulo || "Pelo menos 8 caracteres."}</span>
          </span>
        }
      >
        <input
          className="campo login-input pr-11"
          type={verSenha ? "text" : "password"}
          name="senha"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          placeholder="Crie uma senha"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          required
        />
      </Campo>

      {estado && !estado.ok && (
        <p role="alert" className="bg-perigo-suave text-perigo rounded-xl px-3 py-2.5 text-sm">
          {estado.mensagem}
        </p>
      )}

      <button className="login-botao" disabled={enviando || !pronto}>
        {enviando ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Criando sua conta…
          </>
        ) : (
          <>
            <Sparkles className="size-4" /> Criar minha conta
          </>
        )}
      </button>
    </form>
  );
}
