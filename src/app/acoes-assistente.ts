"use server";

import { comprasDoCartao, montarCartao } from "@/lib/financas/cartao";
import {
  exigirUsuario,
  listarRecorrencias,
  saldosDasContas,
  transacoesDaFila,
  transacoesDoPeriodo,
  transacoesSemData,
  lerCartao,
  listarCofrinhos,
} from "@/lib/dados";
import type { Cliente } from "@/lib/acoes-comum";
import { calcularResumo, filtrarPeriodo } from "@/lib/financas/calculos";
import { hojeISO } from "@/lib/financas/datas";
import { type LinhaMeta, metasDoMes } from "@/lib/financas/metas";
import { contextoParaIA, responderLocal, type DadosAssistente, type Resposta } from "@/lib/financas/assistente";
import { limitesDoMes } from "@/lib/financas/periodo";
import { projecaoDoMesAtual } from "@/lib/financas/projecao";
import { normalizar } from "@/lib/financas/texto";
import type { TransacaoVista } from "@/lib/tipos-app";
import { iaDisponivel, reservarIA, responderComIA } from "@/lib/ia";

export interface RespostaAssistente extends Resposta {
  fonte: "local" | "ia" | "nenhuma";
  /** A pergunta como foi entendida (já juntando a anterior); o app manda de volta na próxima. */
  entendida?: string;
}

const SUGESTOES = ["Como estou este mês?", "Onde gasto mais?", "O que vence esta semana?", "Quanto posso gastar por dia?"];

async function lerMetas(supabase: Cliente) {
  const [metas, cats] = await Promise.all([
    supabase.from("metas").select("id, nome, tipo, categoria_id, valor_centavos").order("criado_em"),
    supabase.from("categorias").select("id, nome, cor"),
  ]);
  return metas.error || cats.error ? undefined : { linhas: metas.data as LinhaMeta[], categorias: cats.data };
}

export async function perguntar(pergunta: string, anterior?: string): Promise<RespostaAssistente> {
  const p = pergunta.trim().slice(0, 300);
  if (!p) return { texto: "Escreva ou fale uma pergunta.", fonte: "nenhuma" };
  const { supabase, perfil, id } = await exigirUsuario();
  const hoje = hojeISO();
  const mes = limitesDoMes(hoje.slice(0, 7));
  const simples = normalizar(`${p} ${(anterior ?? "").slice(0, 400)}`);
  // Saldos e metas só são lidos quando a pergunta fala deles.
  const [comData, semData, recorrencias, abertos, contas, metas, cofrinhos, cartao] = await Promise.all([
    transacoesDoPeriodo(supabase, `${Number(hoje.slice(0, 4)) - 1}-01-01`, mes.fim),
    transacoesSemData(supabase),
    listarRecorrencias(supabase),
    transacoesDaFila(supabase, "abertos", id),
    /\b(tenho|tem|saldo|guardad[oa])\b/.test(simples) ? saldosDasContas(supabase).catch(() => undefined) : undefined,
    /\b(metas?|limites?)\b/.test(simples) ? lerMetas(supabase) : undefined,
    /\b(cofrinhos?|falta\w*|guard\w+|junt\w+|objetivo|tenho)\b/.test(simples) ? listarCofrinhos(supabase).catch(() => undefined) : undefined,
    /\b(faturas?|melhor dia)\b/.test(simples) ? lerCartao(supabase, hoje).catch(() => undefined) : undefined,
  ]);
  const doAno = comData.filter((t) => t.status !== "cancelado");
  const movs = doAno.filter((t) => t.data! <= hoje);
  const modo = perfil.modo_cartao;
  const daConta = (t: TransacaoVista) => ({
    id: t.id,
    descricao: t.descricao,
    pessoa: t.pessoa,
    valorCentavos: t.valorCentavos,
    vencimento: t.vencimento ?? t.data,
  });
  const d: DadosAssistente = {
    movs: movs.filter((t) => t.status === "pago"),
    naoPagos: movs.filter((t) => t.status !== "pago"),
    espera: semData.filter((t) => t.status !== "cancelado"),
    recorrencias,
    projecao: projecaoDoMesAtual(
      movs,
      recorrencias,
      hoje,
      modo,
      abertos.filter((t) => !(t.data && t.data <= hoje)),
    ).projecao,
    hoje,
    modo,
    aPagar: abertos.filter((t) => t.tipo === "saida" || t.tipo === "investimento").map(daConta),
    aReceber: abertos.filter((t) => t.tipo === "entrada").map(daConta),
    contas: contas?.map((c) => ({ nome: c.nome, tipo: c.tipo, saldo: c.saldo, saldoConhecido: !!c.saldoInicial.data })),
    cofrinhos: cofrinhos?.filter((c) => !c.arquivado),
    cartao:
      cartao &&
      montarCartao({
        compras: comprasDoCartao(cartao.movs, cartao.cartoes),
        fechamento: perfil.cartao_dia_fechamento,
        vencimento: perfil.cartao_dia_vencimento,
        hoje,
      }),
    metas: metas && metasDoMes(metas.linhas, metas.categorias, calcularResumo(filtrarPeriodo(doAno, mes.inicio, mes.fim), modo)),
  };
  const ant = anterior?.trim().slice(0, 400) || undefined;
  const local = responderLocal(p, d, ant);
  if (local) return { ...local, fonte: "local" };
  if (iaDisponivel()) {
    if (!(await reservarIA(supabase))) {
      return { texto: "As perguntas com IA de hoje acabaram; amanhã elas voltam. Estas eu respondo sem ela:", sugestoes: SUGESTOES, fonte: "nenhuma" };
    }
    const ia = await responderComIA(ant ? `(Pergunta anterior: ${ant})\n${p}` : p, contextoParaIA(d), hoje);
    if (ia) return { texto: ia, fonte: "ia", entendida: p };
  }
  return {
    texto: iaDisponivel()
      ? "Não consegui responder agora. Tente perguntar de outro jeito."
      : "Essa eu ainda não sei responder. Tente dizer uma categoria, uma pessoa ou um período, ou comece por uma destas:",
    sugestoes: SUGESTOES,
    fonte: "nenhuma",
  };
}
