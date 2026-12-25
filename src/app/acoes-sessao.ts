"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { alertarNovoAcesso } from "@/lib/alerta-acesso";
import { z } from "zod";
import { criarClienteServidor, usuarioAtual } from "@/lib/supabase/server";
import { emailDoUsuario, PADRAO_USUARIO } from "@/lib/login";
import { comoTrocarSenha, forcaSenha } from "@/lib/senha";
import { cliente as clienteSemLogin, tempoDeEspera, tentar } from "@/lib/limite-login";
import { registrarErro } from "@/lib/seguranca";
import { revalidar, uuid } from "@/lib/acoes-comum";

/** Endereço do site: variável de ambiente ou o próprio domínio da requisição (Vercel, celular na rede etc.). */
async function origemDoSite(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------- conta e sessão
export async function salvarModoCartao(modo: "por_compra" | "so_fatura") {
  const u = await usuarioAtual();
  if (!u) return;
  await u.supabase
    .from("usuarios")
    .update({ modo_cartao: z.enum(["por_compra", "so_fatura"]).parse(modo) })
    .eq("id", u.id);
  revalidar();
}

export async function concluirOnboarding(entrada: { modo: "por_compra" | "so_fatura"; remover: string[] }) {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const modo = z.enum(["por_compra", "so_fatura"]).parse(entrada.modo);
  const remover = z.array(uuid).parse(entrada.remover);
  if (remover.length) {
    const { error } = await u.supabase.from("categorias").update({ arquivada: true }).in("id", remover);
    if (error) return { ok: false as const, erro: "Não foi possível salvar as categorias. Tente de novo." };
  }
  const { error } = await u.supabase.from("usuarios").update({ modo_cartao: modo, onboarding_ok: true }).eq("id", u.id);
  if (error) return { ok: false as const, erro: "Não foi possível salvar. Tente de novo." };
  redirect("/?novo=1");
}

export type EstadoEntrar = { ok: boolean; mensagem: string } | null;

export async function entrarComSenha(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const usuario = String(form.get("usuario") ?? "")
    .trim()
    .toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!usuario || !senha) return { ok: false, mensagem: "Digite usuário e senha." };
  if (usuario.length > 120 || senha.length > 200) return { ok: false, mensagem: "Usuário ou senha incorretos." };
  const email = emailDoUsuario(usuario);
  const limite = await tentar("login", email);
  if (limite.segundos > 0) {
    return { ok: false, mensagem: `Muitas tentativas erradas. Por segurança, espere ${tempoDeEspera(limite.segundos)} e tente de novo.` };
  }
  const supabase = await criarClienteServidor();
  const { data: entrou, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (!error) await limite.acertou();
  if (error) {
    if (error.code === "invalid_credentials") {
      // Um pouco de espera a cada erro deixa adivinhar senhas bem mais lento.
      await new Promise((ok) => setTimeout(ok, 600));
      return { ok: false, mensagem: "Usuário ou senha incorretos." };
    }
    return { ok: false, mensagem: "Não foi possível entrar agora. Tente em alguns minutos." };
  }
  // Duas etapas ativas: falta o código do app antes de ver qualquer dado.
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const precisaCodigo = nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2";
  const userAgent = (await headers()).get("user-agent");
  if (entrou.user) after(() => alertarNovoAcesso(entrou.user.id, userAgent, precisaCodigo).catch(() => {}));
  redirect(precisaCodigo ? "/entrar/codigo" : "/");
}

const ERROS_CADASTRO: Record<string, string> = {
  usuario_existe: "Esse usuário já existe. Escolha outro (ou entre com ele).",
  usuario_reservado: "Esse nome de usuário é reservado. Escolha outro.",
  usuario_invalido: "Use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado, sem espaços.",
  senha_invalida: "A senha precisa ter pelo menos 8 caracteres.",
  senha_fraca: "Essa senha é fácil de adivinhar. Misture palavras, números ou símbolos.",
  muitos_cadastros: "Muitas contas novas foram criadas agora. Espere um pouco e tente de novo.",
};

/** Cria uma conta com usuário e senha (sem e-mail) e já entra nela. */
export async function criarConta(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const usuario = String(form.get("usuario") ?? "")
    .trim()
    .toLowerCase();
  const senha = String(form.get("senha") ?? "");
  const nome = String(form.get("nome") ?? "")
    .trim()
    .slice(0, 60);
  if (!PADRAO_USUARIO.test(usuario)) return { ok: false, mensagem: ERROS_CADASTRO.usuario_invalido };
  if (senha.length < 8 || senha.length > 72) return { ok: false, mensagem: ERROS_CADASTRO.senha_invalida };
  if (senha.toLowerCase().includes(usuario)) return { ok: false, mensagem: "A senha não pode conter o nome de usuário." };
  if (forcaSenha(senha, usuario).nivel < 2) return { ok: false, mensagem: ERROS_CADASTRO.senha_fraca };
  // No máximo 15 tentativas de cadastro a cada 15 minutos por aparelho, contando as que falham (contra robôs).
  const limite = await tentar("cadastro");
  if (limite.segundos > 0) return { ok: false, mensagem: `Muitas tentativas de cadastro daqui. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.` };

  const { data: criada, error } = await clienteSemLogin().rpc("criar_conta", {
    p_segredo: process.env.CRON_SECRET ?? "",
    p_usuario: usuario,
    p_senha: senha,
    p_nome: nome,
  });
  if (error) {
    const codigo = Object.keys(ERROS_CADASTRO).find((k) => error.message.includes(k));
    if (codigo) return { ok: false, mensagem: ERROS_CADASTRO[codigo] };
    registrarErro("cadastro", error);
    return { ok: false, mensagem: "Não foi possível criar a conta agora. Tente de novo." };
  }
  // Sem o segredo do servidor, o banco responde "usuário repetido" com null (assim consegue contar a tentativa).
  if (!criada) return { ok: false, mensagem: ERROS_CADASTRO.usuario_existe };

  const supabase = await criarClienteServidor();
  const { error: erroEntrar } = await supabase.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: senha });
  if (erroEntrar) return { ok: false, mensagem: "Conta criada! Agora é só entrar com seu usuário e senha." };
  redirect("/boas-vindas");
}

/**
 * Antes do que não tem volta (trocar a senha, excluir a conta): quem entrou com senha digita a atual; quem entrou com o
 * Google precisa ter entrado há pouco. Devolve a frase da recusa, ou null quando pode seguir.
 */
async function provarQueESou(amr: Parameters<typeof comoTrocarSenha>[0], email: string, atual: string): Promise<string | null> {
  const modo = comoTrocarSenha(amr);
  if (modo === "entrar-de-novo") return "Por segurança, saia e entre de novo antes de continuar.";
  if (modo !== "pedir-atual") return null;
  if (!atual || atual.length > 200) return "Digite a sua senha atual.";
  const limite = await tentar("login", email);
  if (limite.segundos > 0) return `Muitas tentativas erradas. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.`;
  // Um cliente à parte, para não mexer na sessão em uso; a sessão criada só para conferir é encerrada em seguida.
  const conferencia = clienteSemLogin();
  const { error } = await conferencia.auth.signInWithPassword({ email, password: atual });
  if (error) return error.code === "invalid_credentials" ? "A senha atual não confere." : "Não foi possível conferir a senha agora. Tente de novo.";
  await Promise.all([limite.acertou(), conferencia.auth.signOut({ scope: "local" })]);
  return null;
}

/** Troca a senha de quem já está logado. Pede a atual: quem pegou só o aparelho aberto não toma a conta. */
export async function definirSenha(_: EstadoEntrar, form: FormData): Promise<EstadoEntrar> {
  const senha = String(form.get("senha") ?? "");
  const confirmacao = String(form.get("confirmacao") ?? "");
  if (senha.length < 8) return { ok: false, mensagem: "A senha precisa ter pelo menos 8 caracteres." };
  if (senha.length > 72) return { ok: false, mensagem: "A senha pode ter no máximo 72 caracteres." };
  if (senha !== confirmacao) return { ok: false, mensagem: "As duas senhas não são iguais." };
  const supabase = await criarClienteServidor();
  const { data: sessao } = await supabase.auth.getClaims();
  const email = sessao?.claims?.email as string | undefined;
  if (!email) return { ok: false, mensagem: "Sua sessão expirou. Entre de novo." };
  if (forcaSenha(senha, email.split("@")[0]).nivel < 2) return { ok: false, mensagem: ERROS_CADASTRO.senha_fraca };
  const recusa = await provarQueESou(sessao!.claims.amr, email, String(form.get("atual") ?? ""));
  if (recusa) return { ok: false, mensagem: recusa };
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    if (error.code === "same_password") return { ok: false, mensagem: "Essa já é a sua senha atual. Escolha outra." };
    if (error.code === "weak_password") return { ok: false, mensagem: "Essa senha é fraca demais. Use uma mais longa ou misture letras e números." };
    if (error.code === "reauthentication_needed") return { ok: false, mensagem: "Por segurança, saia e entre de novo antes de trocar a senha." };
    return { ok: false, mensagem: "Não foi possível salvar a senha. Tente de novo." };
  }
  // Quem estava com a senha antiga em outro aparelho precisa entrar de novo.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/");
}

export async function entrarComGoogle() {
  const supabase = await criarClienteServidor();
  const origem = await origemDoSite();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origem}/auth/callback` } });
  if (error || !data.url) redirect("/entrar?erro=google");
  redirect(data.url);
}

export async function sair() {
  const supabase = await criarClienteServidor();
  // Só este aparelho; "Sair de todos os aparelhos" fica em Ajustes → Segurança.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/entrar");
}

export async function excluirMinhaConta(senhaAtual: string): Promise<{ ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) redirect("/entrar");
  const { data: sessao } = await u.supabase.auth.getClaims();
  const recusa = await provarQueESou(sessao?.claims?.amr, u.email ?? "", String(senhaAtual ?? ""));
  if (recusa) return { ok: false, erro: recusa };
  // Os arquivos das empresas que são só dela saem primeiro: depois não haveria mais permissão para apagar.
  const { data: arquivos, error: recusado } = await u.supabase.rpc("arquivos_da_minha_conta");
  if (recusado) return { ok: false, erro: "Não foi possível excluir a conta." };
  const lista = (arquivos ?? []) as string[];
  for (let i = 0; i < lista.length; i += 500) {
    const { error: falhou } = await u.supabase.storage.from("anexos").remove(lista.slice(i, i + 500));
    if (falhou) return { ok: false, erro: "Não foi possível apagar os anexos agora. Tente de novo." };
  }
  const { error } = await u.supabase.rpc("excluir_minha_conta");
  if (error) return { ok: false, erro: "Não foi possível excluir a conta." };
  await u.supabase.auth.signOut();
  redirect("/entrar?excluida=1");
}
