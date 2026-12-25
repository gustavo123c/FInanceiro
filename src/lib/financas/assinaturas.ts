// "Detetive de assinaturas": contas que se repetem todo mês, aumentos de preço e serviços parecidos.
import type { Movimento } from "./tipos";
import { normalizar } from "./texto";
import { somarDias } from "./datas";

const SERVICOS: { padrao: RegExp; nome: string; grupo: string }[] = [
  { padrao: /netflix/, nome: "Netflix", grupo: "vídeo" },
  { padrao: /prime video|amazon prime|primevideo/, nome: "Prime Video", grupo: "vídeo" },
  { padrao: /disney/, nome: "Disney+", grupo: "vídeo" },
  { padrao: /\bhbo\b|\bmax\b/, nome: "Max", grupo: "vídeo" },
  { padrao: /globoplay/, nome: "Globoplay", grupo: "vídeo" },
  { padrao: /paramount/, nome: "Paramount+", grupo: "vídeo" },
  { padrao: /apple tv/, nome: "Apple TV+", grupo: "vídeo" },
  { padrao: /spotify/, nome: "Spotify", grupo: "música" },
  { padrao: /deezer/, nome: "Deezer", grupo: "música" },
  { padrao: /apple music/, nome: "Apple Music", grupo: "música" },
  { padrao: /youtube (music|premium)/, nome: "YouTube Premium", grupo: "música" },
  { padrao: /tidal/, nome: "Tidal", grupo: "música" },
  { padrao: /amazon music/, nome: "Amazon Music", grupo: "música" },
  { padrao: /icloud/, nome: "iCloud", grupo: "armazenamento na nuvem" },
  { padrao: /google one|google storage/, nome: "Google One", grupo: "armazenamento na nuvem" },
  { padrao: /dropbox/, nome: "Dropbox", grupo: "armazenamento na nuvem" },
  { padrao: /chatgpt|openai|claude|anthropic|gemini/, nome: "", grupo: "assistente de IA" },
];

export function servicoConhecido(descricao: string): { nome: string; grupo: string } | null {
  const d = normalizar(descricao);
  const s = SERVICOS.find((x) => x.padrao.test(d));
  return s ? { nome: s.nome || descricao.trim(), grupo: s.grupo } : null;
}

export interface Assinatura {
  descricao: string;
  valorMensal: number;
  ultimaData: string | null;
  meses: number;
  grupo: string | null;
  cadastrada: boolean;
}

export interface Aumento {
  descricao: string;
  de: number;
  para: number;
  data: string;
}

export interface RecorrenciaSimples {
  descricao: string;
  tipo: string;
  valorCentavos: number;
  frequencia: "semanal" | "mensal" | "anual";
  ativa: boolean;
}

export interface Detetive {
  assinaturas: Assinatura[];
  totalMensal: number;
  aumentos: Aumento[];
  parecidas: { grupo: string; nomes: string[]; totalMensal: number }[];
}

/** Quantos dias separam as cobranças dentro do mês, sabendo que o dia 31 é vizinho do dia 1. */
function espalhamento(dias: number[]): number {
  const d = [...new Set(dias)].sort((a, b) => a - b);
  const vaos = d.map((x, i) => (i ? x - d[i - 1] : x + 31 - d[d.length - 1]));
  return d.length < 2 ? 0 : 31 - Math.max(...vaos);
}

/** `movs`: lançamentos dos últimos meses (com data). Olha só os gastos. */
export function detetiveDeAssinaturas(movs: Movimento[], recorrencias: RecorrenciaSimples[], hoje: string): Detetive {
  const desde = somarDias(hoje, -190);
  const grupos = new Map<string, Movimento[]>();
  for (const m of movs) {
    if (!m.data || m.tipo !== "saida" || m.data < desde || m.data > hoje || !m.descricao.trim()) continue;
    const k = normalizar(m.descricao);
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }

  const assinaturas: Assinatura[] = [];
  const aumentos: Aumento[] = [];
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.data!.localeCompare(b.data!));
    // Um valor por mês (o último lançado no mês)
    const porMes = new Map<string, Movimento>();
    lista.forEach((m) => porMes.set(m.data!.slice(0, 7), m));
    const doMes = [...porMes.values()];
    const ultima = doMes[doMes.length - 1];
    const servico = servicoConhecido(ultima.descricao);
    const valores = doMes.map((m) => m.valorCentavos);
    const dias = doMes.map((m) => Number(m.data!.slice(8)));
    const regular =
      doMes.length >= 2 &&
      lista.length <= doMes.length + 1 && // não é algo de toda semana (mercado, padaria)
      espalhamento(dias) <= 6 &&
      Math.max(...valores) <= Math.min(...valores) * 1.6;
    const recente = ultima.data! >= somarDias(hoje, -45);
    // Sem cobrança há mais de um mês e meio, foi cancelada: não entra na conta do mês.
    if (!recente || !(regular || servico)) continue;
    assinaturas.push({
      descricao: ultima.descricao.trim(),
      valorMensal: ultima.valorCentavos,
      ultimaData: ultima.data,
      meses: doMes.length,
      grupo: servico?.grupo ?? null,
      cadastrada: false,
    });
    if (doMes.length >= 2) {
      const ant = doMes[doMes.length - 2].valorCentavos;
      if (ultima.valorCentavos - ant >= 100 && ultima.valorCentavos >= ant * 1.02 && ultima.data! >= somarDias(hoje, -60)) {
        aumentos.push({ descricao: ultima.descricao.trim(), de: ant, para: ultima.valorCentavos, data: ultima.data! });
      }
    }
  }

  // Recorrências cadastradas em Ajustes que ainda não apareceram nos lançamentos
  const ja = new Set(assinaturas.map((a) => normalizar(a.descricao)));
  for (const r of recorrencias) {
    if (!r.ativa || r.tipo !== "saida" || ja.has(normalizar(r.descricao))) continue;
    const mensal =
      r.frequencia === "semanal" ? Math.round((r.valorCentavos * 52) / 12) : r.frequencia === "anual" ? Math.round(r.valorCentavos / 12) : r.valorCentavos;
    assinaturas.push({
      descricao: r.descricao,
      valorMensal: mensal,
      ultimaData: null,
      meses: 0,
      grupo: servicoConhecido(r.descricao)?.grupo ?? null,
      cadastrada: true,
    });
  }

  assinaturas.sort((a, b) => b.valorMensal - a.valorMensal);
  const porGrupo = new Map<string, Assinatura[]>();
  assinaturas.filter((a) => a.grupo).forEach((a) => porGrupo.set(a.grupo!, [...(porGrupo.get(a.grupo!) ?? []), a]));
  const parecidas = [...porGrupo.entries()]
    .filter(([, l]) => l.length >= 2)
    .map(([grupo, l]) => ({ grupo, nomes: l.map((a) => a.descricao), totalMensal: l.reduce((s, a) => s + a.valorMensal, 0) }));

  return {
    assinaturas,
    totalMensal: assinaturas.reduce((s, a) => s + a.valorMensal, 0),
    aumentos: aumentos.sort((a, b) => b.data.localeCompare(a.data)),
    parecidas,
  };
}
