"use server";

import { z } from "zod";
import { type DadosLancamento, dataISO, horaAgora, revalidar, uuid } from "@/lib/acoes-comum";
import { listarCofrinhos } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { VALOR_MAXIMO } from "@/lib/lancamentos/regras";
import { montarLinha } from "@/lib/lancamentos/servico";
import { ErroVisivel, erroDoBanco, mensagemSegura } from "@/lib/seguranca";
import { usuarioAtual } from "@/lib/supabase/server";

type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string };
type Usuario = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>;

const dinheiro = z.number().int().max(VALOR_MAXIMO, "Valor alto demais");
const esquema = z.object({
  nome: z.string().trim().min(1, "Dê um nome ao cofrinho").max(60),
  objetivoCentavos: dinheiro.positive("Diga quanto quer juntar"),
  prazo: dataISO.nullable(),
});

async function comUsuario<T extends object>(f: (u: Usuario) => Promise<{ ok: true } & T>): Promise<R<T>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  try {
    const r = await f(u);
    revalidar();
    return r;
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos" };
    return { ok: false, erro: mensagemSegura(e, "Não foi possível salvar. Tente de novo.") };
  }
}

export async function salvarCofrinho(e: {
  id?: string;
  nome: string;
  objetivoCentavos: number;
  prazo: string | null;
  /** Só ao criar: o que já estava guardado antes. */
  inicialCentavos?: number;
}): Promise<R> {
  return comUsuario(async (u) => {
    const d = esquema.parse(e);
    const linha = { nome: d.nome, objetivo_centavos: d.objetivoCentavos, prazo: d.prazo };
    const { data, error } = e.id
      ? await u.supabase.from("cofrinhos").update(linha).eq("id", uuid.parse(e.id)).select("id")
      : await u.supabase
          .from("cofrinhos")
          .insert({ ...linha, inicial_centavos: dinheiro.min(0).parse(e.inicialCentavos ?? 0) })
          .select("id");
    if (error || !data?.length) throw new ErroVisivel(erroDoBanco(error, "Não foi possível salvar o cofrinho."));
    return { ok: true };
  });
}

export async function arquivarCofrinho(id: string, arquivado: boolean): Promise<R> {
  return comUsuario(async (u) => {
    const { data, error } = await u.supabase.from("cofrinhos").update({ arquivado }).eq("id", uuid.parse(id)).select("id");
    if (error || !data?.length) throw new ErroVisivel(erroDoBanco(error, "Não foi possível mudar o cofrinho."));
    return { ok: true };
  });
}

/** Põe ou tira dinheiro: um lançamento comum, que aparece em Lançamentos e pode ser corrigido lá. */
export async function moverCofrinho(e: {
  id: string;
  valorCentavos: number;
  tirar: boolean;
  envioId: string;
}): Promise<R<{ mensagem: string; lancamento: string }>> {
  return comUsuario(async (u) => {
    const id = uuid.parse(e.id);
    const envioId = uuid.parse(e.envioId);
    const valorCentavos = dinheiro.positive("Digite o valor").parse(e.valorCentavos);
    const c = (await listarCofrinhos(u.supabase)).find((x) => x.id === id && !x.arquivado);
    if (!c) throw new ErroVisivel("Este cofrinho não existe mais. Atualize a página.");
    if (e.tirar && valorCentavos > c.guardado) throw new ErroVisivel(`Só há ${formatarBRL(Math.max(0, c.guardado))} em ${c.nome}.`);
    const dados: DadosLancamento = {
      tipo: e.tirar ? "entrada" : "investimento",
      valorCentavos,
      data: hojeISO(),
      descricao: e.tirar ? `Retirada: ${c.nome}` : `Cofrinho: ${c.nome}`,
      categoriaId: null,
      pessoa: null,
      contaId: null,
      contaDestinoId: null,
      observacao: null,
      ehPagamentoFatura: false,
    };
    const linha = await montarLinha(u.supabase, dados);
    const { data, error } = await u.supabase
      .from("transacoes")
      .insert({ ...linha, cofrinho_id: id, origem: "manual", hora: horaAgora(), envio_id: envioId })
      .select("id")
      .maybeSingle<{ id: string }>();
    // O mesmo toque chegou duas vezes: o primeiro já valeu.
    if (error?.code === "23505") return { ok: true, mensagem: `${c.nome} já estava atualizado`, lancamento: "" };
    if (error || !data) throw new ErroVisivel(erroDoBanco(error, "Não foi possível salvar. Tente de novo."));
    const agora = c.guardado + (e.tirar ? -valorCentavos : valorCentavos);
    return {
      ok: true,
      lancamento: data.id,
      mensagem:
        agora >= c.objetivoCentavos
          ? `${c.nome}: objetivo alcançado, com ${formatarBRL(agora)}`
          : `${c.nome}: ${formatarBRL(agora)} de ${formatarBRL(c.objetivoCentavos)}`,
    };
  });
}
