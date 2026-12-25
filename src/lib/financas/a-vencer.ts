// "luz 180 vence dia 28", "aluguel dia 5 do mês que vem", "pagar internet 99 sexta": conta que ainda não saiu.
import { somarDias } from "./datas";
import { diasNoMes } from "./periodo";

const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const FERIA = `(?:${SEMANA.join("|")})(?:-feira)?`;
const MES_QUE_VEM = "(?:mes que vem|proximo mes)";
/** Um dia dito de qualquer jeito. */
const QUANDO = [
  "hoje|hj",
  "depois de amanha|amanha",
  `(?:n[oa] )?(?:proxim[oa] )?${FERIA}(?: que vem)?`,
  "(?:na )?(?:semana que vem|proxima semana)",
  "daqui a \\d{1,2} dias?",
  `(?:no )?dia \\d{1,2}(?: (?:do |no )?${MES_QUE_VEM}| de (?:${MESES.join("|")}))?`,
  `(?:no )?${MES_QUE_VEM}`,
  "\\d{1,2}/\\d{1,2}(?:/(?:\\d{4}|\\d{2}))?",
].join("|");
const FIM = "(?=$|[\\s,.;!])";

/** Dizem que a conta ainda vai ser paga; o dia que vem depois é o vencimento. */
const VENCE = new RegExp(`(?:^|\\s)(?:(?:que |com )?(venceu|vencida|vencido|vence|vencendo|vencimento|vencer|ate)(?: (?:em|no|na|o))?) (${QUANDO})${FIM}`);
/** Só existem no futuro, mesmo sem "vence". */
const FUTURO = new RegExp(
  `(?:^|\\s)(depois de amanha|amanha|(?:n[oa] )?proxim[oa] ${FERIA}|(?:n[oa] )?${FERIA} que vem|(?:na )?(?:semana que vem|proxima semana)|daqui a \\d{1,2} dias?|(?:(?:no )?dia \\d{1,2} )?(?:do |no )?${MES_QUE_VEM})${FIM}`,
);
/** "pagar luz 180", "tenho que receber 50 da Ana". */
const FALTA = /^(?:(?:tenho que|tem que|preciso|falta|lembrar de|lembrar que tenho que) )?(pagar|receber) /;
const ALGUM_DIA = new RegExp(`(?:^|\\s)(${QUANDO})${FIM}`);

const iso = (mes: string, dia: number) => `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, "0")}`;
function mesMais(hoje: string, n: number): string {
  const total = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** O dia dito, olhando para a frente (ou para trás, em "venceu"). null: esse dia não existe. */
function resolver(quando: string, hoje: string, atras: boolean): string | null {
  const q = quando.replace(/^n[oa] /, "");
  if (/^(hoje|hj)$/.test(q)) return hoje;
  if (q === "amanha") return somarDias(hoje, 1);
  if (q === "depois de amanha") return somarDias(hoje, 2);
  if (/semana/.test(q)) return somarDias(hoje, 7);
  const daqui = q.match(/^daqui a (\d+)/);
  if (daqui) return somarDias(hoje, Number(daqui[1]));
  const barra = q.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d+))?$/);
  const doMes = q.match(/^dia (\d{1,2}) de (\S+)$/);
  if (barra || doMes) {
    const dia = Number((barra ?? doMes)![1]);
    const mes = barra ? Number(barra[2]) : MESES.indexOf(doMes![2]) + 1;
    if (mes < 1 || mes > 12 || dia < 1) return null;
    const ano = barra?.[3] ? Number(barra[3].length === 2 ? `20${barra[3]}` : barra[3]) : Number(hoje.slice(0, 4));
    const em = (a: number) => {
      const m = `${a}-${String(mes).padStart(2, "0")}`;
      return dia <= diasNoMes(m) ? iso(m, dia) : null;
    };
    if (barra?.[3]) return em(ano);
    const deste = em(ano);
    if (atras) return deste && deste <= hoje ? deste : em(ano - 1);
    return deste && deste >= hoje ? deste : em(ano + 1);
  }
  const noDia = q.match(/^dia (\d{1,2})/);
  if (noDia) {
    const dia = Number(noDia[1]);
    if (dia < 1 || dia > 31) return null;
    if (/mes/.test(q)) return iso(mesMais(hoje, 1), dia);
    const deste = iso(hoje.slice(0, 7), dia);
    if (atras) return deste <= hoje ? deste : iso(mesMais(hoje, -1), dia);
    return deste >= hoje ? deste : iso(mesMais(hoje, 1), dia);
  }
  if (/mes/.test(q)) return iso(mesMais(hoje, 1), Number(hoje.slice(8)));
  const alvo = SEMANA.findIndex((d) => q.includes(d));
  if (alvo < 0) return null;
  const hojeN = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const falta = (alvo - hojeN + 7) % 7;
  if (atras) return somarDias(hoje, falta ? falta - 7 : 0);
  return somarDias(hoje, falta || (/vem|proxim/.test(q) ? 7 : 0));
}

/** Quando a conta vence e o texto sem essa parte. null: a frase fala de algo que já aconteceu. */
export function lerVencimento(original: string, hoje: string): { data: string; texto: string; receber: boolean } | null {
  const texto = original.normalize("NFC");
  const plano = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  // Sem os acentos, cada letra continua no mesmo lugar: dá para cortar no texto original.
  if (plano.length !== texto.length) return null;
  const falta = plano.match(FALTA);
  const inicio = falta ? falta[0].length : 0;
  const resto = plano.slice(inicio);
  const vence = resto.match(VENCE);
  const m = vence ?? resto.match(FUTURO) ?? (falta && resto.match(ALGUM_DIA));
  if (!m) return falta ? { data: hoje, texto: texto.slice(inicio), receber: falta[1] === "receber" } : null;
  const data = resolver((vence ? m[2] : m[1]).trim(), hoje, !!vence && /^venc(?:eu|id)/.test(vence[1]));
  if (!data) return null;
  const corte = inicio + m.index!;
  return {
    data,
    texto: `${texto.slice(inicio, corte)} ${texto.slice(corte + m[0].length)}`.replace(/\s+/g, " ").trim(),
    receber: falta?.[1] === "receber",
  };
}
