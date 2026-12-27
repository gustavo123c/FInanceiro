"use server";

// Segurança da conta: verificação em duas etapas (app autenticador), sair de todos os aparelhos e cópia completa.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { criarClienteServidor, usuarioAtual } from "@/lib/supabase/server";
import { tempoDeEspera, tentar } from "@/lib/limite-login";
import { provarQueESou } from "@/lib/prova-senha";
import { registrarErro } from "@/lib/seguranca";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

const CODIGO = /^\d{6}$/;
const limpar = (c: string) => String(c ?? "").replace(/\D/g, "");

async function fatorAtivo(supabase: Cliente) {
  const { data } = await supabase.auth.mfa.listFactors();
  return (data?.all ?? []).find((f) => f.factor_type === "totp" && f.status === "verified") ?? null;
}

/** Confere o código com limite de tentativas por aparelho (8 em 15 minutos) e por conta (10, somando todos). */
async function conferirCodigo(supabase: Cliente, factorId: string, codigo: string): Promise<string | null> {
  if (!CODIGO.test(codigo)) return "Digite os 6 números do app.";
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims?.sub) return "Sua sessão expirou. Entre de novo.";
  const limite = await tentar("codigo", sessao.claims.sub);
  if (limite.segundos > 0) return `Muitos códigos errados. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.`;
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo });
  if (!error) await limite.acertou();
  return error ? "Código errado ou vencido. Confira o app e digite o número que está aparecendo agora." : null;
}

/** Passo 1: gera o QR Code para ler no app autenticador. Pede a senha: quem pegou só o aparelho aberto não tranca o dono para fora. */
export async function iniciarDuasEtapas(senha: string): Promise<R<{ id: string; qr: string; segredo: string }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const { data: lista } = await u.supabase.auth.mfa.listFactors();
  if ((lista?.all ?? []).some((f) => f.status === "verified")) return { ok: false, erro: "A verificação em duas etapas já está ativa." };
  const { data: sessao } = await u.supabase.auth.getClaims();
  const recusa = await provarQueESou(sessao?.claims?.amr, u.email ?? "", String(senha ?? ""));
  if (recusa) return { ok: false, erro: recusa };
  // Tentativas anteriores que não foram confirmadas
  for (const f of lista?.all ?? []) if (f.status !== "verified") await u.supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await u.supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Saldo ${Date.now()}`, issuer: "Saldo" });
  if (error || !data) return { ok: false, erro: "Não foi possível começar agora. Tente de novo." };
  return { ok: true, id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret };
}

/** Passo 2: confirma com o primeiro código do app. A partir daí, todo login pede o código. Devolve os códigos de recuperação. */
export async function confirmarDuasEtapas(id: string, codigo: string): Promise<R<{ codigos: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const erro = await conferirCodigo(u.supabase, String(id), limpar(codigo));
  if (erro) return { ok: false, erro };
  const { data, error } = await u.supabase.rpc("gerar_codigos_recuperacao");
  if (error) registrarErro("códigos de recuperação", error); // já está ativa: dá para gerar depois, em Ajustes
  revalidatePath("/ajustes");
  return { ok: true, codigos: (data as string[] | null) ?? [] };
}

/** Códigos novos (os anteriores deixam de valer). Pede o código do app: um código de recuperação desliga as duas etapas. */
export async function gerarCodigosRecuperacao(codigo: string): Promise<R<{ codigos: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const fator = await fatorAtivo(u.supabase);
  if (!fator) return { ok: false, erro: "Ative a verificação em duas etapas antes." };
  const recusa = await conferirCodigo(u.supabase, fator.id, limpar(codigo));
  if (recusa) return { ok: false, erro: recusa };
  const { data, error } = await u.supabase.rpc("gerar_codigos_recuperacao");
  if (error) return { ok: false, erro: "Não foi possível gerar os códigos agora. Tente de novo." };
  revalidatePath("/ajustes");
  return { ok: true, codigos: data as string[] };
}

/** Desliga, pedindo um código do app (quem roubou só a sessão não consegue). */
export async function desativarDuasEtapas(codigo: string): Promise<R> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const fator = await fatorAtivo(u.supabase);
  if (!fator) return { ok: true };
  const erro = await conferirCodigo(u.supabase, fator.id, limpar(codigo));
  if (erro) return { ok: false, erro };
  const { error } = await u.supabase.auth.mfa.unenroll({ factorId: fator.id });
  if (error) return { ok: false, erro: "Não foi possível desativar agora. Tente de novo." };
  revalidatePath("/ajustes");
  return { ok: true };
}

export type EstadoCodigo = { ok: false; mensagem: string } | null;

/** Login, segunda etapa: o código do app depois do usuário e senha. */
export async function verificarCodigoLogin(_: EstadoCodigo, form: FormData): Promise<EstadoCodigo> {
  const supabase = await criarClienteServidor();
  const fator = await fatorAtivo(supabase);
  if (!fator) redirect("/");
  const erro = await conferirCodigo(supabase, fator.id, limpar(String(form.get("codigo") ?? "")));
  if (erro) return { ok: false, mensagem: erro };
  redirect("/");
}

/** Perdeu o celular: um código de recuperação desliga as duas etapas e tira a conta dos outros aparelhos. O banco limita os erros. */
export async function entrarComRecuperacao(_: EstadoCodigo, form: FormData): Promise<EstadoCodigo> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("usar_codigo_recuperacao", { p_codigo: String(form.get("codigo") ?? "").slice(0, 40) });
  if (error) return { ok: false, mensagem: "Não foi possível conferir agora. Tente de novo." };
  if (data === "espere") return { ok: false, mensagem: "Muitos códigos errados. Espere 1 hora e tente de novo." };
  if (data !== "ok") return { ok: false, mensagem: "Código errado ou já usado. Confira a sua lista." };
  await supabase.auth.signOut({ scope: "others" });
  await supabase.auth.refreshSession(); // a sessão guardada ainda dizia que faltava o código do app
  redirect("/ajustes?recuperada=1#seguranca");
}

/** Encerra a sessão em todos os aparelhos (inclusive este). */
export async function sairDeTodos() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/entrar?saiu=todos");
}

// Com a ordem de leitura: sem ela, uma página pode repetir ou pular linhas.
const TABELAS = [
  "usuarios",
  "empresas",
  "membros",
  "contas",
  "categorias",
  "pessoas",
  "centros_custo",
  "empreendimentos",
  "transacoes",
  "recorrencias",
  "metas",
  "cofrinhos",
  "regras_categorizacao",
  "comentarios",
  "anexos",
  "extratos",
  "extrato_itens",
  "titulares",
  "conexoes_bancarias",
  "sincronizacoes",
  "conciliacao_rejeicoes",
  "pix_recebedor",
] as const;

const CHAVES: Partial<Record<(typeof TABELAS)[number], string[]>> = { membros: ["empresa_id", "usuario_id"], pix_recebedor: ["usuario_id"] };

/** Cópia completa de tudo o que você pode ver (o RLS decide), em JSON. */
export async function copiaCompleta(): Promise<R<{ json: string; linhas: number }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const copia: Record<string, unknown[]> = {};
  let linhas = 0;
  for (const t of TABELAS) {
    const todas: unknown[] = [];
    // O Supabase devolve no máximo 1000 linhas por vez
    for (let de = 0; ; de += 1000) {
      let pagina = u.supabase.from(t).select("*");
      for (const coluna of CHAVES[t] ?? ["id"]) pagina = pagina.order(coluna);
      const { data, error } = await pagina.range(de, de + 999);
      if (error) return { ok: false, erro: "Não foi possível montar a cópia agora. Tente de novo." };
      todas.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    copia[t] = todas;
    linhas += todas.length;
  }
  return { ok: true, linhas, json: JSON.stringify({ app: "Saldo", feito_em: new Date().toISOString(), tabelas: copia }, null, 1) };
}
