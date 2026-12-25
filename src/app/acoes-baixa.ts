"use server";

import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { capitalizar, normalizar } from "@/lib/financas/texto";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { erroDoBanco, mensagemSegura } from "@/lib/seguranca";
import type { StatusLancamento } from "@/lib/tipos-app";
import { uuid, dataISO, revalidar, type Resultado } from "@/lib/acoes-comum";
import { montarLinha } from "@/app/acoes-lancamentos";

// ---------------------------------------------------------------- recorrências
/** Lança a conta fixa e avança a data, tudo numa operação do banco. `data` é a que a pessoa viu: o segundo clique é recusado. */
export async function lancarRecorrencia(id: string, data: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  if (!uuid.safeParse(id).success || !dataISO.safeParse(data).success) return { ok: false, erro: "Dados inválidos" };
  const { data: r, error: semLeitura } = await u.supabase.from("recorrencias").select("descricao").eq("id", id).maybeSingle<{ descricao: string }>();
  if (semLeitura) return { ok: false, erro: "Não foi possível lançar agora. Tente de novo." };
  if (!r) return { ok: false, erro: "Recorrência não encontrada. Atualize a página." };
  const { error } = await u.supabase.rpc("lancar_recorrencia", { p_id: id, p_data: data, p_descricao_normalizada: normalizar(r.descricao) });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível lançar. Tente de novo.") };
  revalidar();
  return { ok: true, mensagem: `${r.descricao} lançado` };
}

// ---------------------------------------------------------------- "na espera": receber (ou pagar)
/**
 * Dá baixa num lançamento "na espera" na data informada.
 * Valor inteiro: o próprio lançamento ganha a data. Parte do valor: cria um lançamento com a data e o
 * valor recebido, e o restante continua na espera.
 */
export async function receberDaEspera(
  id: string,
  data: string,
  valorCentavos: number,
  /** Valor que a tela mostrava: se já mudou (segundo clique, colega), o banco recusa. */
  esperadoCentavos: number,
): Promise<Resultado<{ parcial: boolean; novoId: string | null; valorAntes: number }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const inteiro = z.number().int().positive();
  const e = z
    .object({ id: uuid, data: z.iso.date(), valor: inteiro, esperado: inteiro })
    .safeParse({ id, data, valor: valorCentavos, esperado: esperadoCentavos });
  if (!e.success) return { ok: false, erro: "Confira a data e o valor." };
  const { data: r, error } = await u.supabase
    .rpc("receber_da_espera", { p_id: id, p_data: data, p_valor: valorCentavos, p_esperado: esperadoCentavos })
    .single<{ novo_id: string | null; valor_antes: number }>();
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar agora. Tente de novo.") };
  revalidar();
  return { ok: true, parcial: r.novo_id !== null, novoId: r.novo_id, valorAntes: Number(r.valor_antes) };
}

/** Marca uma conta como paga (ou recebida) na data informada. Devolve como estava, para "Desfazer". */
export async function darBaixa(id: string, data: string): Promise<Resultado<{ antes: { status: StatusLancamento; data: string | null } }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const e = z.object({ id: uuid, data: z.iso.date() }).safeParse({ id, data });
  if (!e.success || data > hojeISO()) return { ok: false, erro: "Escolha uma data até hoje." };
  const { data: antes } = await u.supabase
    .from("transacoes")
    .select("status, data")
    .eq("id", id)
    .in("status", ["pendente", "em_revisao", "aprovado"])
    .maybeSingle<{ status: StatusLancamento; data: string | null }>();
  if (!antes) return { ok: false, erro: "Essa conta já foi paga ou cancelada. Atualize a página." };
  const { data: mudou, error } = await u.supabase.from("transacoes").update({ status: "pago", data }).eq("id", id).eq("status", antes.status).select("id");
  if (error || !mudou.length) return { ok: false, erro: "Não foi possível salvar. Seu acesso pode ser só de consulta." };
  revalidar();
  return { ok: true, antes };
}

/** Desfaz a baixa: volta à situação e à data de antes. */
export async function desfazerBaixa(id: string, antes: { status: StatusLancamento; data: string | null }): Promise<{ ok: boolean }> {
  const u = await usuarioAtual();
  const e = z.object({ id: uuid, status: z.enum(["pendente", "em_revisao", "aprovado"]), data: z.iso.date().nullable() }).safeParse({ id, ...antes });
  if (!u || !e.success) return { ok: false };
  const { data, error } = await u.supabase
    .from("transacoes")
    .update({ status: e.data.status, data: e.data.data })
    .eq("id", id)
    .eq("status", "pago")
    .select("id");
  revalidar();
  return { ok: !error && data.length > 0 };
}

/** Desfaz receberDaEspera: tudo volta para a espera como estava. */
export async function desfazerRecebimento(id: string, novoId: string | null, valorAntes: number): Promise<{ ok: true } | { ok: false; erro: string }> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const e = z.object({ id: uuid, novoId: uuid.nullable(), valor: z.number().int().positive() }).safeParse({ id, novoId, valor: valorAntes });
  if (!e.success) return { ok: false, erro: "Não foi possível desfazer." };
  const { error } = await u.supabase.rpc("desfazer_recebimento", { p_id: id, p_novo: novoId, p_valor_antes: valorAntes });
  if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível desfazer. Tente de novo.") };
  revalidar();
  return { ok: true };
}

// ---------------------------------------------------------------- rachar a conta
const esquemaRacha = z.object({
  /** Código deste "Salvar": repetido depois de uma queda, o banco aceita só o primeiro. */
  envioId: uuid,
  transacaoId: uuid,
  partes: z
    .array(z.object({ pessoa: z.string().trim().min(1, "Falta o nome de alguém").max(60), valorCentavos: z.number().int().positive().max(100_000_000_00) }))
    .min(1, "Escolha com quem rachar")
    .max(20),
});

/**
 * Rachar um gasto: cada parte vira "a receber" na espera (entrada sem data, com a pessoa),
 * e aparece em "Quem te deve" com a cobrança pronta. O gasto original continua inteiro:
 * você pagou tudo, e o dinheiro de cada um entra quando ele te pagar.
 */
export async function racharLancamento(entrada: z.infer<typeof esquemaRacha>): Promise<Resultado<{ mensagem: string; ids: string[] }>> {
  const u = await usuarioAtual();
  if (!u) return { ok: false, erro: "Sua sessão expirou. Entre de novo." };
  const p = esquemaRacha.safeParse(entrada);
  if (!p.success) return { ok: false, erro: p.error.issues[0]?.message ?? "Dados inválidos" };
  const { supabase } = u;
  const { data: original } = await supabase.from("transacoes").select("id, descricao, valor_centavos, data, tipo").eq("id", p.data.transacaoId).maybeSingle();
  if (!original || original.tipo !== "saida") return { ok: false, erro: "Só dá para rachar um gasto." };
  const soma = p.data.partes.reduce((s, x) => s + x.valorCentavos, 0);
  if (soma > Number(original.valor_centavos)) return { ok: false, erro: "As partes somam mais do que o gasto." };
  try {
    const linhas = [];
    for (const parte of p.data.partes) {
      const { linha } = await montarLinha(supabase, {
        tipo: "entrada",
        valorCentavos: parte.valorCentavos,
        data: null,
        descricao: `Parte de ${original.descricao}`.slice(0, 120),
        categoriaId: null,
        pessoa: parte.pessoa,
        contaId: null,
        contaDestinoId: null,
        observacao: `Rachado de "${original.descricao}"${original.data ? ` (${formatarData(original.data)})` : ""}`,
        ehPagamentoFatura: false,
      });
      linhas.push({ ...linha, origem: "manual" as const, chave_dedup: `${linha.chave_dedup}|racha|${original.id}|${normalizar(parte.pessoa)}` });
    }
    // Gravam juntas: o código na primeira protege todas.
    const { data, error } = await supabase
      .from("transacoes")
      .insert(linhas.map((l, i) => ({ ...l, envio_id: i ? null : p.data.envioId })))
      .select("id");
    if (error?.code === "23505") {
      revalidar();
      return { ok: true, ids: [], mensagem: "Essa divisão já estava salva" };
    }
    if (error) return { ok: false, erro: erroDoBanco(error, "Não foi possível salvar a divisão. Tente de novo.") };
    revalidar();
    const nomes = p.data.partes.map((x) => capitalizar(x.pessoa).split(/\s+/)[0]);
    const quem = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
    return { ok: true, ids: (data ?? []).map((d) => d.id), mensagem: `${quem} ${nomes.length === 1 ? "te deve" : "te devem"} ${formatarBRL(soma)}` };
  } catch (e) {
    return { ok: false, erro: mensagemSegura(e, "Não foi possível rachar agora. Tente de novo.") };
  }
}
