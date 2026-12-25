// Notificações do dia: contas que vencem amanhã, o que não entrou no prazo, limites de categoria e o resumo de domingo.
import { formatarBRL } from "./dinheiro";
import { diaDaSemana } from "./datas";

export interface DadosAvisoUsuario {
  usuario_id: string;
  hoje: string; // AAAA-MM-DD (horário de Brasília)
  inscricoes: { endpoint: string; p256dh: string; auth: string }[] | null;
  vencendo: { id: string; descricao: string; valor: number; data: string }[];
  /** Era para ter entrado ontem e continua em aberto. */
  receber?: { id: string; descricao: string; pessoa: string | null; valor: number; data: string }[];
  limites: { id: string; categoria: string; limite: number; gasto: number }[];
  semana: number;
  semana_anterior: number;
}

export interface Aviso {
  /** Chaves que, já registradas, impedem repetir este aviso. A primeira identifica o aviso. */
  chaves: string[];
  titulo: string;
  corpo: string;
  url: string;
  tag: string;
}

const brl = (c: number) => formatarBRL(c).replace(/ /g, " ");

function lista(nomes: string[]) {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

export function montarAvisos(u: DadosAvisoUsuario): Aviso[] {
  const avisos: Aviso[] = [];
  const mes = u.hoje.slice(0, 7);

  // Contas que vencem amanhã (um aviso só, com todas).
  if (u.vencendo.length) {
    const total = u.vencendo.reduce((s, v) => s + Number(v.valor), 0);
    const [primeira] = u.vencendo;
    avisos.push({
      chaves: u.vencendo.map((v) => `vence:${v.id}:${v.data}`),
      titulo: u.vencendo.length === 1 ? `Amanhã vence: ${primeira.descricao}` : `Amanhã vencem ${u.vencendo.length} contas`,
      corpo:
        u.vencendo.length === 1
          ? `${brl(Number(primeira.valor))}. Separe o dinheiro para não pagar juros.`
          : `${lista(u.vencendo.slice(0, 4).map((v) => `${v.descricao} (${brl(Number(v.valor))})`))}${u.vencendo.length > 4 ? " e mais" : ""}. Total: ${brl(total)}.`,
      url: "/",
      tag: "vencimentos",
    });
  }

  // O que era para ter entrado ontem: no dia seguinte ainda dá para cobrar sem constrangimento.
  if (u.receber?.length) {
    const nome = (r: { descricao: string; pessoa: string | null }) => (r.pessoa && r.pessoa !== r.descricao ? `${r.descricao}, de ${r.pessoa}` : r.descricao);
    const total = u.receber.reduce((s, r) => s + Number(r.valor), 0);
    const [primeiro] = u.receber;
    const um = u.receber.length === 1;
    avisos.push({
      chaves: u.receber.map((r) => `receber:${r.id}:${r.data}`),
      titulo: um ? `Não entrou ontem: ${primeiro.descricao}` : `${u.receber.length} valores não entraram ontem`,
      corpo: um
        ? `${brl(total)}${primeiro.pessoa && primeiro.pessoa !== primeiro.descricao ? ` de ${primeiro.pessoa}` : ""}. Toque para marcar como recebido ou cobrar.`
        : `${lista(u.receber.slice(0, 4).map(nome))}${u.receber.length > 4 ? " e mais" : ""}. Total: ${brl(total)}.`,
      url: "/vencimentos?tipo=receber",
      tag: "receber",
    });
  }

  // Limites de categoria: avisa ao passar de 80% e ao estourar (uma vez por mês cada).
  for (const l of u.limites) {
    const limite = Number(l.limite);
    const gasto = Number(l.gasto);
    if (limite <= 0) continue;
    const fracao = gasto / limite;
    if (fracao >= 1) {
      avisos.push({
        chaves: [`limite:${l.id}:${mes}:100`, `limite:${l.id}:${mes}:80`],
        titulo: `Limite de ${l.categoria} estourado`,
        corpo: `Você gastou ${brl(gasto)} de ${brl(limite)} este mês (${brl(gasto - limite)} acima).`,
        url: "/resumo",
        tag: `limite-${l.id}`,
      });
    } else if (fracao >= 0.8) {
      avisos.push({
        chaves: [`limite:${l.id}:${mes}:80`],
        titulo: `${l.categoria}: ${Math.floor(fracao * 100)}% do limite`,
        corpo: `Gastou ${brl(gasto)} de ${brl(limite)}. Ainda dá ${brl(limite - gasto)} até o fim do mês.`,
        url: "/resumo",
        tag: `limite-${l.id}`,
      });
    }
  }

  // Domingo: como foi a semana.
  if (diaDaSemana(u.hoje) === 0 && (u.semana > 0 || u.semana_anterior > 0)) {
    const semana = Number(u.semana);
    const antes = Number(u.semana_anterior);
    let comparacao = "";
    if (antes > 0) {
      const v = (semana - antes) / antes;
      if (Math.abs(v) < 0.05) comparacao = "Parecido com a semana anterior.";
      else if (v < 0) comparacao = `${Math.round(-v * 100)}% a menos que na semana anterior. Mandou bem!`;
      else comparacao = `${Math.round(v * 100)}% a mais que na semana anterior.`;
    }
    avisos.push({
      chaves: [`semana:${u.hoje}`],
      titulo: `Sua semana: ${brl(semana)} em gastos`,
      corpo: `${comparacao} Toque para ver para onde foi.`.trim(),
      url: "/resumo",
      tag: "semana",
    });
  }
  return avisos;
}
