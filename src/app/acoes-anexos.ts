"use server";

// Documentos dos lançamentos e cadastros. O arquivo vai do navegador direto para o bucket privado, com um endereço de envio
// que o servidor assina (assim não passa pelo limite de tamanho das funções). Quem pode o quê é decidido pelo RLS.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import {
  CATEGORIAS_ANEXO,
  COLUNA_VINCULO,
  LIMITE_EMPRESA,
  categoriaPeloNome,
  conteudoConfere,
  nomeLimpo,
  problemaDoArquivo,
  tamanhoLegivel,
  tipoDoArquivo,
  type Anexo,
  type CategoriaAnexo,
  type TipoVinculo,
  type Vinculo,
} from "@/lib/anexos";
import { COLUNAS_ANEXO, paraAnexo, type LinhaAnexo } from "@/lib/anexos-banco";
import { ErroVisivel, mensagemSegura, registrarErro } from "@/lib/seguranca";
import { REDE } from "@/lib/supabase/config";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Sessao = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;
const uuid = z.uuid();
const BUCKET = "anexos";
/** A coluna e o id do registro. O banco recusa registro de outra empresa. */
const esquemaVinculo = z.object({ tipo: z.enum(Object.keys(COLUNA_VINCULO) as [TipoVinculo, ...TipoVinculo[]]), id: uuid });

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

/** Os primeiros bytes do arquivo guardado, sem baixar o resto. */
async function comecoDoArquivo(u: Sessao, caminho: string): Promise<Uint8Array> {
  const { data, error } = await u.supabase.storage.from(BUCKET).createSignedUrl(caminho, 60);
  if (error) throw error;
  const buscar = ("global" in REDE && REDE.global?.fetch) || fetch;
  const r = await buscar(data.signedUrl, { headers: { Range: "bytes=0-4095" }, cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`leitura do arquivo: ${r.status}`);
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  while (total < 4096) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    total += value.length;
  }
  await leitor.cancel().catch(() => {});
  return new Uint8Array(Buffer.concat(partes).subarray(0, 4096));
}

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

/** Passo 2, depois do envio: confere o que chegou de verdade e liga ao registro. */
export async function confirmarAnexo(id: string, nome: string, vinculo: Vinculo): Promise<R<{ anexo: Anexo }>> {
  return executar<{ anexo: Anexo }>(async (u) => {
    const limpo = nomeLimpo(String(nome));
    const v = esquemaVinculo.nullable().parse(vinculo);
    const t = tipoDoArquivo(limpo);
    if (!t) return { ok: false, erro: "Tipo de arquivo não aceito." };
    const caminho = caminhoDe(await empresaParaEditar(u), uuid.parse(id), t.extensao);
    const { data: info, error: semArquivo } = await u.supabase.storage.from(BUCKET).info(caminho);
    if (semArquivo || !info?.size) return { ok: false, erro: "O arquivo não chegou inteiro. Tente de novo." };
    if (!conteudoConfere(await comecoDoArquivo(u, caminho), t.extensao)) {
      // Se já houver um registro com este caminho, a confirmação é repetida e o arquivo fica.
      const { data: registrado } = await u.supabase.from("anexos").select("id").eq("caminho", caminho).maybeSingle();
      if (!registrado) await u.supabase.storage.from(BUCKET).remove([caminho]);
      return { ok: false, erro: `O conteúdo não é de um arquivo .${t.extensao}. Abra o arquivo original e salve de novo nesse formato.` };
    }
    const { data, error } = await u.supabase
      .from("anexos")
      .insert({
        id,
        nome: limpo,
        categoria: categoriaPeloNome(limpo),
        tipo: info.contentType ?? t.tipo,
        tamanho: info.size,
        caminho,
        ...(v && { [COLUNA_VINCULO[v.tipo]]: v.id }),
      })
      .select(COLUNAS_ANEXO)
      .single<LinhaAnexo>();
    if (error) {
      // 23505: este mesmo arquivo já foi registrado (confirmação repetida), então não apaga.
      if (error.code !== "23505") await u.supabase.storage.from(BUCKET).remove([caminho]);
      if (error.code === "23503") return { ok: false, erro: "Este registro não existe mais." };
      throw error;
    }
    revalidatePath("/", "layout");
    return { ok: true, anexo: paraAnexo(data) };
  });
}

export async function listarAnexos(vinculo: NonNullable<Vinculo>): Promise<R<{ anexos: Anexo[] }>> {
  return executar(async (u) => {
    const v = esquemaVinculo.parse(vinculo);
    const { data, error } = await u.supabase.from("anexos").select(COLUNAS_ANEXO).eq(COLUNA_VINCULO[v.tipo], v.id).order("criado_em").returns<LinhaAnexo[]>();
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
      if (sobrou) registrarErro("anexo apagado, arquivo ficou", sobrou);
    }
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
