"use server";

// Anexos dos lançamentos. O arquivo vai do navegador direto para o bucket privado, com um endereço de envio
// que o servidor assina (assim não passa pelo limite de tamanho das funções). Quem pode o quê é decidido pelo RLS.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import {
  CATEGORIAS_ANEXO,
  LIMITE_EMPRESA,
  categoriaPeloNome,
  nomeLimpo,
  problemaDoArquivo,
  tamanhoLegivel,
  tipoDoArquivo,
  type Anexo,
  type CategoriaAnexo,
} from "@/lib/anexos";
import { COLUNAS_ANEXO, paraAnexo, type LinhaAnexo } from "@/lib/anexos-banco";
import { ErroVisivel, mensagemSegura } from "@/lib/seguranca";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;
const uuid = z.uuid();
const BUCKET = "anexos";

async function executar<T extends object>(f: (u: Sessao) => Promise<R<T>>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    return await f(u);
  } catch (e) {
    return { ok: false, erro: mensagemSegura(e, "Não foi possível concluir agora. Tente de novo.") };
  }
}

async function empresaParaEditar(u: Sessao): Promise<string> {
  const [{ data: empresa }, { data: pode }] = await Promise.all([u.supabase.rpc("empresa_atual"), u.supabase.rpc("pode_editar")]);
  if (!empresa || !pode) throw new ErroVisivel("Seu acesso é só de leitura nesta empresa.");
  return empresa as string;
}

const caminhoDe = (empresa: string, id: string, extensao: string) => `${empresa}/${id}.${extensao}`;

/** Passo 1: confere o arquivo e devolve um endereço de envio que só serve para ele. */
export async function prepararAnexo(nome: string, tamanho: number): Promise<R<{ id: string; url: string; tipo: string }>> {
  return executar<{ id: string; url: string; tipo: string }>(async (u) => {
    const limpo = nomeLimpo(String(nome));
    const problema = problemaDoArquivo({ name: limpo, size: Number(tamanho) });
    if (problema) return { ok: false, erro: problema };
    const { extensao, tipo } = tipoDoArquivo(limpo)!;
    const empresa = await empresaParaEditar(u);
    const { data: usado } = await u.supabase.rpc("espaco_anexos", { p_empresa: empresa });
    if (Number(usado ?? 0) + tamanho > LIMITE_EMPRESA) {
      return { ok: false, erro: `Não cabe: a empresa já usa ${tamanhoLegivel(Number(usado))} dos 500 MB. Apague documentos antigos em Documentos.` };
    }
    const id = randomUUID();
    const { data, error } = await u.supabase.storage.from(BUCKET).createSignedUploadUrl(caminhoDe(empresa, id, extensao));
    if (error) throw error;
    return { ok: true, id, url: data.signedUrl, tipo };
  });
}

/** Passo 2, depois do envio: confere o que chegou de verdade e liga ao lançamento. */
export async function confirmarAnexo(id: string, nome: string, transacaoId: string): Promise<R<{ anexo: Anexo }>> {
  return executar<{ anexo: Anexo }>(async (u) => {
    const limpo = nomeLimpo(String(nome));
    const t = tipoDoArquivo(limpo);
    if (!t) return { ok: false, erro: "Tipo de arquivo não aceito." };
    const caminho = caminhoDe(await empresaParaEditar(u), uuid.parse(id), t.extensao);
    const { data: info, error: semArquivo } = await u.supabase.storage.from(BUCKET).info(caminho);
    if (semArquivo || !info?.size) return { ok: false, erro: "O arquivo não chegou inteiro. Tente de novo." };
    const { data, error } = await u.supabase
      .from("anexos")
      .insert({
        id,
        nome: limpo,
        categoria: categoriaPeloNome(limpo),
        tipo: info.contentType ?? t.tipo,
        tamanho: info.size,
        caminho,
        transacao_id: uuid.parse(transacaoId),
      })
      .select(COLUNAS_ANEXO)
      .single<LinhaAnexo>();
    if (error) {
      // 23505: este mesmo arquivo já foi registrado (confirmação repetida), então não apaga.
      if (error.code !== "23505") await u.supabase.storage.from(BUCKET).remove([caminho]);
      if (error.code === "23503") return { ok: false, erro: "Este lançamento não existe mais." };
      throw error;
    }
    revalidatePath("/", "layout");
    return { ok: true, anexo: paraAnexo(data) };
  });
}

export async function listarAnexos(transacaoId: string): Promise<R<{ anexos: Anexo[] }>> {
  return executar(async (u) => {
    const { data, error } = await u.supabase
      .from("anexos")
      .select(COLUNAS_ANEXO)
      .eq("transacao_id", uuid.parse(transacaoId))
      .order("criado_em")
      .returns<LinhaAnexo[]>();
    if (error) throw error;
    return { ok: true, anexos: data.map(paraAnexo) };
  });
}

export async function mudarCategoriaAnexo(id: string, categoria: CategoriaAnexo): Promise<R> {
  return executar(async (u) => {
    if (!Object.hasOwn(CATEGORIAS_ANEXO, categoria)) return { ok: false, erro: "Tipo de documento inválido." };
    const { data, error } = await u.supabase.from("anexos").update({ categoria }).eq("id", uuid.parse(id)).select("id");
    if (error) throw error;
    if (!data.length) return { ok: false, erro: "Você não tem permissão para isso, ou o arquivo não existe mais." };
    revalidatePath("/documentos");
    return { ok: true };
  });
}

/** Apaga o registro e o arquivo. Não dá para desfazer. */
export async function excluirAnexo(id: string): Promise<R> {
  return executar(async (u) => {
    const { data, error } = await u.supabase.from("anexos").delete().eq("id", uuid.parse(id)).select("caminho");
    if (error) throw error;
    if (!data.length) return { ok: false, erro: "Você não tem permissão para isso, ou o arquivo não existe mais." };
    const caminhos = data.map((a) => a.caminho as string | null).filter((c): c is string => !!c);
    if (caminhos.length) {
      const { error: sobrou } = await u.supabase.storage.from(BUCKET).remove(caminhos);
      if (sobrou) console.error("anexo: registro apagado, mas o arquivo ficou", sobrou.message);
    }
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
