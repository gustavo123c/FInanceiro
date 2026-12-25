"use server";

import { exigirUsuario, listarRecorrencias, transacoesDaFila, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { contextoParaIA, responderLocal, type DadosAssistente, type Resposta } from "@/lib/financas/assistente";
import { projecaoDoMesAtual } from "@/lib/financas/projecao";
import { iaDisponivel, reservarIA, responderComIA } from "@/lib/ia";

export interface RespostaAssistente extends Resposta {
  fonte: "local" | "ia" | "nenhuma";
  /** A pergunta como foi entendida (já juntando a anterior); o app manda de volta na próxima. */
  entendida?: string;
}

const SUGESTOES = ["Como estou este mês?", "Onde gasto mais?", "Mostre meus últimos gastos", "Quanto posso gastar por dia?"];

export async function perguntar(pergunta: string, anterior?: string): Promise<RespostaAssistente> {
  const p = pergunta.trim().slice(0, 300);
  if (!p) return { texto: "Escreva ou fale uma pergunta.", fonte: "nenhuma" };
  const { supabase, perfil, id } = await exigirUsuario();
  const hoje = hojeISO();
  const [comData, semData, recorrencias, abertos] = await Promise.all([
    transacoesDoPeriodo(supabase, `${Number(hoje.slice(0, 4)) - 1}-01-01`, hoje),
    transacoesSemData(supabase),
    listarRecorrencias(supabase),
    transacoesDaFila(supabase, "abertos", id),
  ]);
  const movs = comData.filter((t) => t.status !== "cancelado");
  const modo = perfil.modo_cartao;
  const d: DadosAssistente = {
    movs,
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
    aPagar: abertos.filter((t) => t.tipo === "saida" || t.tipo === "investimento"),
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
