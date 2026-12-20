"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { capitalizar, normalizar } from "@/lib/financas/texto";
import { limparDocumento, problemaDoDocumento } from "@/lib/financas/documento";

type Salvo = { ok: true; id: string } | { ok: false; erro: string };
type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

const uuid = z.uuid("Cadastro inválido");
const opcional = (max: number, mensagem: string) =>
  z
    .string()
    .trim()
    .max(max, mensagem)
    .transform((v) => v || null);

const esquemaTitular = z
  .object({
    id: uuid.optional(),
    nome: z.string().trim().min(1, "Digite o nome").max(80, "Use até 80 letras no nome"),
    tipo: z.enum(["pf", "pj"]),
    documento: z.string().max(30).transform(limparDocumento),
  })
  .superRefine((e, ctx) => {
    const problema = problemaDoDocumento(e.documento, e.tipo);
    if (problema) ctx.addIssue({ code: "custom", message: problema, path: ["documento"] });
  });

const esquemaPessoa = z
  .object({
    id: uuid.optional(),
    nome: z.string().trim().min(1, "Digite o nome").max(60, "Use até 60 letras no nome"),
    tipo: z.enum(["cliente", "fornecedor", "ambos", "outro"]),
    documento: z.string().max(30).transform(limparDocumento),
    email: opcional(120, "E-mail longo demais").refine((v) => !v || z.email().safeParse(v).success, "Esse e-mail não parece certo. Confira."),
    telefone: opcional(30, "Telefone longo demais").refine((v) => !v || /^[0-9+() .-]{8,30}$/.test(v), "Esse telefone não parece certo. Confira."),
  })
  .superRefine((e, ctx) => {
    const problema = problemaDoDocumento(e.documento);
    if (problema) ctx.addIssue({ code: "custom", message: problema, path: ["documento"] });
  });

export type DadosTitular = z.input<typeof esquemaTitular>;
export type DadosPessoa = z.input<typeof esquemaPessoa>;

async function gravar(tabela: "titulares" | "pessoas", id: string | undefined, dados: Record<string, unknown>, repetido: string): Promise<Salvo> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const supabase: Cliente = u.supabase;
  const { data, error } = id ? await supabase.from(tabela).update(dados).eq("id", id).select("id") : await supabase.from(tabela).insert(dados).select("id");
  if (error) {
    return {
      ok: false,
      erro: error.code === "23505" ? repetido : error.code === "42501" ? "Seu acesso é só de consulta." : "Não foi possível salvar. Tente de novo.",
    };
  }
  // Sem erro e sem linha: o banco não deixou alterar (perfil de consulta) ou o cadastro não existe mais.
  if (!data.length) return { ok: false, erro: "Não foi possível salvar. Seu acesso pode ser só de consulta." };
  revalidatePath("/", "layout");
  return { ok: true, id: data[0].id };
}

const invalido = (e: z.ZodError): Salvo => ({ ok: false, erro: e.issues[0]?.message ?? "Dados inválidos" });

export async function salvarTitular(entrada: DadosTitular): Promise<Salvo> {
  const e = esquemaTitular.safeParse(entrada);
  if (!e.success) return invalido(e.error);
  const { id, nome, tipo, documento } = e.data;
  return gravar("titulares", id, { nome, tipo, documento: documento || null }, "Já existe um titular com esse nome ou documento.");
}

export async function salvarPessoa(entrada: DadosPessoa): Promise<Salvo> {
  const e = esquemaPessoa.safeParse(entrada);
  if (!e.success) return invalido(e.error);
  const { id, documento, ...resto } = e.data;
  const nome = capitalizar(resto.nome);
  return gravar(
    "pessoas",
    id,
    { ...resto, nome, nome_normalizado: normalizar(nome), documento: documento || null },
    "Já existe um cadastro com esse nome (veja também os arquivados).",
  );
}

/** Arquivado some das escolhas novas, mas continua nos lançamentos e relatórios antigos. */
export async function arquivarCadastro(tabela: "titulares" | "pessoas", id: string, arquivar: boolean): Promise<Salvo> {
  const e = z.object({ tabela: z.enum(["titulares", "pessoas"]), id: uuid, arquivar: z.boolean() }).safeParse({ tabela, id, arquivar });
  if (!e.success) return invalido(e.error);
  return gravar(e.data.tabela, e.data.id, e.data.tabela === "titulares" ? { arquivado: arquivar } : { arquivada: arquivar }, "");
}
