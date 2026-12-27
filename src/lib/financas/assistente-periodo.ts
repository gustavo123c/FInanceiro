// Assistente: descobre de que período a pergunta fala ("mês passado", "dia 5", "desde outubro"…).
import { diaDaSemana, somarDias, ultimoDiaDaSemana } from "./datas";
import { MESES, deslocarMes, diasNoMes, limitesDoMes, nomeMes } from "./periodo";
import { normalizar } from "./texto";

export interface Periodo {
  inicio: string;
  fim: string;
  rotulo: string;
}

const NUMEROS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  doze: 12,
  quinze: 15,
  vinte: 20,
  trinta: 30,
  sessenta: 60,
  noventa: 90,
};
const NUM = `(\\d+|${Object.keys(NUMEROS).join("|")})`;
const numero = (s: string) => NUMEROS[s] ?? Number(s);
const MES = `(${MESES.map(normalizar).join("|")})`;
const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const NOMES_DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const RE_ULTIMOS = new RegExp(`\\b(?:ultim[oa]s?|nos|nas|ha|faz)?\\s*${NUM}\\s+(dias?|semanas?|mes|meses)\\b`);
const RE_FAIXA = new RegExp(
  `\\b(?:de|do|dia|entre)\\s+(?:dia\\s+|o\\s+dia\\s+)?(\\d{1,2})\\s+(?:a|ao|ate|e)\\s+(?:o\\s+)?(?:dia\\s+)?(\\d{1,2})(?:\\s+(?:de\\s+)?${MES})?\\b`,
);
const RE_DIA = new RegExp(`\\bdia\\s+(\\d{1,2})(?:\\s+(?:de\\s+)?${MES}|\\s+(\\d{1,2}))?\\b`);
const RE_DESDE = new RegExp(`\\bdesde\\s+(?:(?:o\\s+)?mes\\s+de\\s+)?${MES}(?:\\s+de\\s+(20\\d\\d))?\\b`);
const RE_MES = new RegExp(`\\b${MES}(?:\\s+(?:de\\s+)?(20\\d\\d))?\\b`);
const RE_ANO = /\b(?:em|de|no ano de|ano de|ano)\s+(20\d\d)\b/;
const RE_DIA_SEMANA = new RegExp(`\\b(?:no|na|neste|nesta|nessa|nesse|ultim[oa]|de|do|da)\\s+(${DIAS.join("|")})(?:\\s+feira)?(?:\\s+passad[oa])?\\b`);

/** Trechos que dizem o período, para trocar o período de uma pergunta anterior pelo da nova. */
const RE_PERIODO = new RegExp(
  [
    RE_FAIXA.source,
    `(?:\\bno\\s+)?${RE_DIA.source}`,
    RE_DESDE.source,
    "\\b(?:n?[oa]\\s+|n?este\\s+|n?esse\\s+|ultimo\\s+)?(?:fim|final)\\s+de\\s+semana(?:\\s+passado)?\\b",
    `\\b(?:n?[oa]s?\\s+)?(?:ultim[oa]s?\\s+)?${NUM}\\s+(?:dias?|semanas?|mes|meses)(?:\\s+atras)?\\b`,
    "\\b(?:n?[oa]s?\\s+)?ultim[oa]s?\\s+(?:dias|semanas|meses)\\b",
    "\\b(?:n?est[ae]|ness[ae]|ess[ae]|n?[oa])?\\s*\\b(?:semana|mes|ano)\\b(?:\\s+(?:passad[oa]|retrasad[oa]|anterior|todo|atual))?",
    "\\b(?:no\\s+)?ultimo\\s+mes\\b",
    "\\b(?:(?:ate\\s+)?hoje|anteontem|ontem)\\b",
    `\\b(?:em|de|no mes de)?\\s*${RE_MES.source}`,
    RE_ANO.source,
    RE_DIA_SEMANA.source,
  ].join("|"),
  "g",
);

export function temPeriodo(p: string): boolean {
  return p.search(RE_PERIODO) >= 0;
}

export function removerPeriodo(p: string): string {
  return p.replace(RE_PERIODO, " ").replace(/\s+/g, " ").trim();
}

/** Só o trecho do período ("quanto gastei com uber mes passado" → "mes passado"). */
export function trechoPeriodo(p: string): string {
  return [...p.matchAll(RE_PERIODO)].map((m) => m[0].trim()).join(" ");
}

/** Quantos meses a pergunta pede ("últimos 3 meses" → 3); null se não falar disso. */
export function mesesPedidos(p: string): number | null {
  const m = p.match(RE_ULTIMOS);
  return m && m[2].startsWith("mes") ? Math.max(1, Math.min(24, numero(m[1]))) : null;
}

const dd = (n: number) => String(n).padStart(2, "0");
const indiceMes = (nome: string) => MESES.findIndex((m) => normalizar(m) === nome);

/** Mês citado pelo nome: sem ano, vale o mais recente que já começou. */
function mesCitado(nome: string, ano: string | undefined, hoje: string): string {
  const i = indiceMes(nome) + 1;
  let a = ano ? Number(ano) : Number(hoje.slice(0, 4));
  if (!ano && i > Number(hoje.slice(5, 7))) a--;
  return `${a}-${dd(i)}`;
}

export function rotuloDoMes(mes: string, hoje: string): string {
  const nome = nomeMes(mes).toLowerCase();
  return mes.slice(0, 4) === hoje.slice(0, 4) ? nome : `${nome} de ${mes.slice(0, 4)}`;
}

/** Festas com dia certo. Só com "no/na" ou "dia de" antes: "presente de natal" é um assunto. */
const FESTAS: [RegExp, string][] = [
  [/\b(?:n[oa]|(?:no )?dia (?:de|do)) (?:(?:vespera|noite) de) natal\b/g, "no dia 24 de dezembro"],
  [/\b(?:no|(?:no )?dia (?:de|do)) natal\b/g, "no dia 25 de dezembro"],
  [/\b(?:n[oa]|(?:no )?dia (?:de|do)) (?:reveillon|virada(?: (?:do|de) ano)?|vespera de ano novo)\b/g, "no dia 31 de dezembro"],
  [/\b(?:no|(?:no )?dia (?:de|do)) ano novo\b/g, "no dia 1 de janeiro"],
];

/** "dezembro do ano passado" → "dezembro de 2025"; "dezembro passado", dito em dezembro, também. */
export function datarMeses(p: string, hoje: string): string {
  const ano = Number(hoje.slice(0, 4));
  return FESTAS.reduce((t, [re, dia]) => t.replace(re, dia), p)
    .replace(new RegExp(`\\b${MES} (?:do|de|no) ano (?:passado|anterior)\\b`, "g"), `$1 de ${ano - 1}`)
    .replace(new RegExp(`\\b${MES} passado\\b`, "g"), (_, nome: string) => (indiceMes(nome) + 1 === Number(hoje.slice(5, 7)) ? `${nome} de ${ano - 1}` : nome));
}

/** Todos os meses citados pelo nome, na ordem em que aparecem. */
export function mesesCitados(p: string, hoje: string): string[] {
  return [...p.matchAll(new RegExp(RE_MES.source, "g"))].map((m) => mesCitado(m[1], m[2], hoje));
}

/** "este mês" (padrão), "mês passado", "em novembro de 2025", "últimos 5 dias", "dia 5", "de 1 a 10", "desde outubro", "fim de semana", "na sexta"… */
export function periodoDaPergunta(p: string, hoje: string): Periodo {
  const mesAtual = hoje.slice(0, 7);
  const diaHoje = Number(hoje.slice(8));
  if (/(?<!ate )\bhoje\b/.test(p)) return { inicio: hoje, fim: hoje, rotulo: "hoje" };
  if (/\banteontem\b/.test(p)) {
    const o = somarDias(hoje, -2);
    return { inicio: o, fim: o, rotulo: "anteontem" };
  }
  if (/\bontem\b/.test(p)) {
    const o = somarDias(hoje, -1);
    return { inicio: o, fim: o, rotulo: "ontem" };
  }

  const faixa = p.match(RE_FAIXA);
  if (faixa) {
    const [a, b] = [Number(faixa[1]), Number(faixa[2])];
    const mes = faixa[3] ? mesCitado(faixa[3], undefined, hoje) : mesAtual;
    if (a >= 1 && b >= a && b <= diasNoMes(mes))
      return { inicio: `${mes}-${dd(a)}`, fim: `${mes}-${dd(b)}`, rotulo: `de ${a} a ${b} de ${rotuloDoMes(mes, hoje)}` };
  }
  const umDia = p.match(RE_DIA);
  if (umDia) {
    const n = Number(umDia[1]);
    let mes = mesAtual;
    if (umDia[2]) mes = mesCitado(umDia[2], undefined, hoje);
    else if (umDia[3] && Number(umDia[3]) >= 1 && Number(umDia[3]) <= 12) mes = mesCitado(normalizar(MESES[Number(umDia[3]) - 1]), undefined, hoje);
    else if (n > diaHoje) mes = deslocarMes(mesAtual, -1);
    if (n >= 1 && n <= diasNoMes(mes)) return { inicio: `${mes}-${dd(n)}`, fim: `${mes}-${dd(n)}`, rotulo: `no dia ${n} de ${rotuloDoMes(mes, hoje)}` };
  }
  const desde = p.match(RE_DESDE);
  if (desde) {
    const mes = mesCitado(desde[1], desde[2], hoje);
    return { inicio: `${mes}-01`, fim: hoje, rotulo: `desde ${rotuloDoMes(mes, hoje)}` };
  }

  if (/\b(fim|final) de semana\b/.test(p)) {
    const ds = diaDaSemana(hoje);
    // Sábado mais recente; "passado" durante o próprio fim de semana é o anterior.
    let sabado = ultimoDiaDaSemana(hoje, 6);
    if (/semana passado/.test(p) && (ds === 6 || ds === 0)) sabado = somarDias(sabado, -7);
    return { inicio: sabado, fim: somarDias(sabado, 1), rotulo: `no fim de semana (${sabado.slice(8)}/${sabado.slice(5, 7)})` };
  }

  const ultimos = p.match(RE_ULTIMOS);
  if (ultimos) {
    const n = Math.max(1, Math.min(730, numero(ultimos[1])));
    const unidade = ultimos[2];
    if (unidade.startsWith("dia")) return { inicio: somarDias(hoje, -(n - 1)), fim: hoje, rotulo: n === 1 ? "hoje" : `nos últimos ${n} dias` };
    if (unidade.startsWith("semana"))
      return { inicio: somarDias(hoje, -(7 * n - 1)), fim: hoje, rotulo: n === 1 ? "nos últimos 7 dias" : `nas últimas ${n} semanas` };
    const ini = deslocarMes(mesAtual, -(Math.min(24, n) - 1));
    return { inicio: `${ini}-01`, fim: hoje, rotulo: n === 1 ? "este mês" : `nos últimos ${n} meses` };
  }

  if (/\bsemana (passada|anterior)\b/.test(p)) {
    const domingo = somarDias(hoje, -diaDaSemana(hoje));
    return { inicio: somarDias(domingo, -7), fim: somarDias(domingo, -1), rotulo: "na semana passada" };
  }
  if (/\b(esta|essa|nesta|nessa) semana\b/.test(p)) return { inicio: somarDias(hoje, -diaDaSemana(hoje)), fim: hoje, rotulo: "nesta semana" };
  if (/\bsemana\b/.test(p) && !/dia da semana/.test(p)) return { inicio: somarDias(hoje, -6), fim: hoje, rotulo: "nos últimos 7 dias" };
  if (/\b(mes passado|ultimo mes|mes anterior|mes retrasado)\b/.test(p)) {
    const m = deslocarMes(mesAtual, /retrasado/.test(p) ? -2 : -1);
    return { ...limitesDoMes(m), rotulo: `em ${rotuloDoMes(m, hoje)}` };
  }
  if (/\bano (passado|anterior)\b/.test(p)) {
    const a = Number(hoje.slice(0, 4)) - 1;
    return { inicio: `${a}-01-01`, fim: `${a}-12-31`, rotulo: `em ${a}` };
  }

  const mes = p.match(RE_MES);
  if (mes) {
    const m = mesCitado(mes[1], mes[2], hoje);
    return { ...limitesDoMes(m), rotulo: `em ${rotuloDoMes(m, hoje)}` };
  }
  const ano = p.match(RE_ANO)?.[1] ?? (/\b(este ano|esse ano|neste ano|nesse ano|no ano|ano todo)\b/.test(p) ? hoje.slice(0, 4) : null);
  if (ano) return { inicio: `${ano}-01-01`, fim: ano === hoje.slice(0, 4) ? hoje : `${ano}-12-31`, rotulo: `em ${ano}` };

  const ds = p.match(RE_DIA_SEMANA);
  if (ds) {
    const d = ultimoDiaDaSemana(hoje, DIAS.indexOf(ds[1]));
    const masculino = ds[1] === "domingo" || ds[1] === "sabado";
    return { inicio: d, fim: d, rotulo: `${masculino ? "no" : "na"} ${NOMES_DIAS[DIAS.indexOf(ds[1])]} (${d.slice(8)}/${d.slice(5, 7)})` };
  }
  return { ...limitesDoMes(mesAtual), rotulo: "este mês" };
}
