"use server";

import { exigirUsuario, listarRecorrencias, transacoesDoPeriodo, transacoesSemData } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";
import { deslocarMes } from "@/lib/financas/periodo";
import { contextoParaIA, responderLocal, type DadosAssistente } from "@/lib/financas/assistente";
import { projecaoDoMesAtual } from "@/lib/financas/projecao";
import { iaDisponivel, responderComIA } from "@/lib/ia";

export interface RespostaAssistente {
  texto: string;
  itens?: string[];
  fonte: "local" | "ia" | "nenhuma";
  /** A pergunta como foi entendida (já juntando a anterior); o app manda de volta na próxima. */
  entendida?: string;
}

const SUGESTOES = [
  "Quanto posso gastar por dia?",
  "Quanto gastei com Uber este mês?",
  "Quanto gastei nos últimos 5 dias?",
  "Em que posso cortar?",
  "Quem me deve?",
  "Quanto sobrou no mês passado?",
];

export async function perguntar(pergunta: string, anterior?: string): Promise<RespostaAssistente> {
  const p = pergunta.trim().slice(0, 300);
  if (!p) return { texto: "Escreva ou fale uma pergunta.", fonte: "nenhuma" };
  const { supabase, perfil } = await exigirUsuario();
  const hoje = hojeISO();
  const [comData, semData, recorrencias] = await Promise.all([
    transacoesDoPeriodo(supabase, `${deslocarMes(hoje.slice(0, 7), -12)}-01`, hoje),
    transacoesSemData(supabase),
    listarRecorrencias(supabase),
  ]);
  const movs = comData.filter((t) => t.status !== "cancelado");
  const modo = perfil.modo_cartao;
  const d: DadosAssistente = {
    movs,
    espera: semData.filter((t) => t.status !== "cancelado"),
    recorrencias,
    projecao: projecaoDoMesAtual(movs, recorrencias, hoje, modo).projecao,
    hoje,
    modo,
  };
  const ant = anterior?.trim().slice(0, 400) || undefined;
  const local = responderLocal(p, d, ant);
  if (local) return { ...local, fonte: "local" };
  if (iaDisponivel()) {
    const ia = await responderComIA(ant ? `(Pergunta anterior: ${ant})\n${p}` : p, contextoParaIA(d), hoje);
    if (ia) return { texto: ia, fonte: "ia", entendida: p };
  }
  return {
    texto: iaDisponivel() ? "Não consegui responder agora. Tente perguntar de outro jeito." : "Ainda não sei responder essa. Perguntas que eu entendo:",
    itens: SUGESTOES,
    fonte: "nenhuma",
  };
}
