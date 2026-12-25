// "O que fazer agora": contas, contas fixas, fatura e o que está na espera, numa lista só, na ordem em que apertam.
import { somarDias } from "./datas";
import { deslocarMes, diasNoMes } from "./periodo";

export interface LancamentoAberto {
  id: string;
  descricao: string;
  tipo: string;
  valorCentavos: number;
  vencimento: string | null;
  data: string | null;
}

export interface Tarefa<T extends LancamentoAberto = LancamentoAberto> {
  chave: string;
  descricao: string;
  /** null: não tem dia certo (está na espera) */
  data: string | null;
  atrasada: boolean;
  entrada: boolean;
  valorCentavos: number | null;
  acao: { tipo: "baixa"; t: T } | { tipo: "espera"; t: T } | { tipo: "lancar"; id: string } | null;
}

interface Fixa {
  id: string;
  descricao: string;
  tipo: string;
  valorCentavos: number;
  proximaData: string;
  ativa: boolean;
}

export function montarTarefas<T extends LancamentoAberto>(p: {
  hoje: string;
  /** quantos dias à frente olhar */
  dias: number;
  emAberto: T[];
  naEspera: T[];
  recorrencias: Fixa[];
  diaDaFatura: number | null;
}): Tarefa<T>[] {
  const limite = somarDias(p.hoje, p.dias);
  const lista: Tarefa<T>[] = [];
  for (const t of p.emAberto) {
    if (!t.vencimento || t.vencimento > limite) continue;
    lista.push({
      chave: `conta-${t.id}`,
      descricao: t.descricao,
      data: t.vencimento,
      atrasada: t.vencimento < p.hoje,
      entrada: t.tipo === "entrada",
      valorCentavos: t.valorCentavos,
      acao: { tipo: "baixa", t },
    });
  }
  for (const r of p.recorrencias) {
    if (!r.ativa || r.proximaData > limite) continue;
    lista.push({
      chave: `fixa-${r.id}`,
      descricao: r.descricao,
      data: r.proximaData,
      atrasada: r.proximaData < p.hoje,
      entrada: r.tipo === "entrada",
      valorCentavos: r.valorCentavos,
      acao: { tipo: "lancar", id: r.id },
    });
  }
  if (p.diaDaFatura) {
    const no = (m: string) => `${m}-${String(Math.min(p.diaDaFatura!, diasNoMes(m))).padStart(2, "0")}`;
    const mes = p.hoje.slice(0, 7);
    const data = no(mes) < p.hoje ? no(deslocarMes(mes, 1)) : no(mes);
    if (data <= limite) lista.push({ chave: "fatura", descricao: "Fatura do cartão", data, atrasada: false, entrada: false, valorCentavos: null, acao: null });
  }
  lista.sort((a, b) => a.data!.localeCompare(b.data!) || (b.valorCentavos ?? 0) - (a.valorCentavos ?? 0));
  // Sem dia certo vem depois, do maior para o menor.
  const daLista = new Set(p.emAberto.filter((t) => t.vencimento).map((t) => t.id));
  const espera = p.naEspera.filter((t) => !daLista.has(t.id)).sort((a, b) => b.valorCentavos - a.valorCentavos);
  return [
    ...lista,
    ...espera.map((t) => ({
      chave: `espera-${t.id}`,
      descricao: t.descricao,
      data: null,
      atrasada: false,
      entrada: t.tipo === "entrada",
      valorCentavos: t.valorCentavos,
      acao: { tipo: "espera" as const, t },
    })),
  ];
}
