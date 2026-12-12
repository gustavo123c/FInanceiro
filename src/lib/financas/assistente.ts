// Assistente "Pergunte": responde perguntas comuns com os próprios números, sem IA.
// O que ele não entende pode ir para a IA (se estiver ligada) — ver src/app/acoes-assistente.ts.
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, contaComoSaida, filtrarPeriodo, maioresGastos } from "./calculos";
import { formatarBRL } from "./dinheiro";
import { diaDaSemana, somarDias } from "./datas";
import { MESES, deslocarMes, limitesDoMes, nomeMes } from "./periodo";
import { normalizar } from "./texto";
import { detetiveDeAssinaturas, type RecorrenciaSimples } from "./assinaturas";
import { agruparPorPessoa } from "./cobranca";
import type { Projecao } from "./projecao";

export interface Periodo {
  inicio: string;
  fim: string;
  rotulo: string;
}

export interface Resposta {
  texto: string;
  itens?: string[];
}

export interface DadosAssistente {
  movs: Movimento[]; // com data, sem cancelados (últimos ~12 meses)
  espera: Movimento[]; // "Na espera"
  recorrencias: RecorrenciaSimples[];
  projecao: Projecao | null;
  hoje: string;
  modo: ModoCartao;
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
const RE_ULTIMOS = new RegExp(`\\b(?:ultim[oa]s?|nos|nas|ha|faz)?\\s*${NUM}\\s+(dias?|semanas?|mes|meses)\\b`);

/** Trechos que dizem o período, para trocar o período de uma pergunta anterior pelo da nova. */
const RE_PERIODO = new RegExp(
  [
    `\\b(?:n?[oa]s?\\s+)?(?:ultim[oa]s?\\s+)?${NUM}\\s+(?:dias?|semanas?|mes|meses)(?:\\s+atras)?\\b`,
    "\\b(?:n?[oa]s?\\s+)?ultim[oa]s?\\s+(?:dias|semanas|meses)\\b",
    "\\b(?:n?est[ae]|ness[ae]|ess[ae]|n?[oa])?\\s*(?:semana|mes|ano)(?:\\s+(?:passad[oa]|anterior|todo|atual))?\\b",
    "\\b(?:no\\s+)?ultimo\\s+mes\\b",
    "\\b(?:hoje|ontem)\\b",
    `\\b(?:em|de|no mes de)?\\s*(?:${MESES.map(normalizar).join("|")})\\b`,
  ].join("|"),
  "g",
);

export function temPeriodo(p: string): boolean {
  RE_PERIODO.lastIndex = 0;
  return RE_PERIODO.test(p);
}

export function removerPeriodo(p: string): string {
  return p.replace(RE_PERIODO, " ").replace(/\s+/g, " ").trim();
}

/** "este mês" (padrão), "mês passado", "em novembro", "últimos 3 meses", "últimos 5 dias", "semana passada", "este ano", "hoje", "ontem". */
export function periodoDaPergunta(p: string, hoje: string): Periodo {
  const mesAtual = hoje.slice(0, 7);
  if (/\bhoje\b/.test(p)) return { inicio: hoje, fim: hoje, rotulo: "hoje" };
  if (/\bontem\b/.test(p)) {
    const o = somarDias(hoje, -1);
    return { inicio: o, fim: o, rotulo: "ontem" };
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
  if (/\bsemana\b/.test(p)) return { inicio: somarDias(hoje, -6), fim: hoje, rotulo: "nos últimos 7 dias" };
  if (/\b(mes passado|ultimo mes|mes anterior)\b/.test(p)) {
    const m = deslocarMes(mesAtual, -1);
    return { ...limitesDoMes(m), rotulo: `em ${nomeMes(m).toLowerCase()}` };
  }
  if (/\b(este ano|esse ano|no ano|ano todo)\b/.test(p)) return { inicio: `${hoje.slice(0, 4)}-01-01`, fim: hoje, rotulo: `em ${hoje.slice(0, 4)}` };
  for (let i = 0; i < 12; i++) {
    const nome = normalizar(MESES[i]);
    if (new RegExp(`\\b${nome}\\b`).test(p)) {
      let ano = Number(hoje.slice(0, 4));
      if (i + 1 > Number(hoje.slice(5, 7))) ano--;
      const m = `${ano}-${String(i + 1).padStart(2, "0")}`;
      return { ...limitesDoMes(m), rotulo: `em ${MESES[i]}` };
    }
  }
  return { ...limitesDoMes(mesAtual), rotulo: "este mês" };
}

const brl = (c: number) => formatarBRL(c);

/** Acha o assunto ("uber", "alimentação", "Zeca") entre categorias, pessoas e descrições conhecidas. */
function assunto(p: string, movs: Movimento[]): { termo: string; nome: string; filtro: (m: Movimento) => boolean } | null {
  // chave sem acento → nome como está nos lançamentos ("alimentacao" → "Alimentação")
  const candidatos = new Map<string, { nome: string; filtro: (m: Movimento) => boolean }>();
  for (const m of movs) {
    if (m.categoria) {
      const c = normalizar(m.categoria);
      candidatos.set(c, { nome: m.categoria, filtro: (x) => !!x.categoria && normalizar(x.categoria) === c });
    }
    if (m.pessoa) {
      const c = normalizar(m.pessoa);
      candidatos.set(c, { nome: m.pessoa, filtro: (x) => !!x.pessoa && normalizar(x.pessoa) === c });
    }
  }
  for (const m of movs) {
    for (const original of m.descricao.split(/\s+/)) {
      const palavra = normalizar(original).replace(/[^a-z0-9]/g, "");
      if (palavra.length >= 3 && !candidatos.has(palavra))
        candidatos.set(palavra, {
          nome: original.replace(/[^\p{L}\p{N}]/gu, ""),
          filtro: (x) =>
            normalizar(x.descricao)
              .split(/[^a-z0-9]+/)
              .includes(palavra),
        });
    }
  }
  const IGNORAR = new Set([
    "gastei",
    "gasto",
    "gastos",
    "quanto",
    "mes",
    "este",
    "esse",
    "passado",
    "com",
    "recebi",
    "entrou",
    "total",
    "ano",
    "semana",
    "ultimos",
    "meses",
    "hoje",
    "ontem",
    "dias",
    "semanas",
    "ultimas",
    "passada",
    "quantos",
    "mas",
  ]);
  // Vale o assunto citado por último (numa continuação, "e com uber?" troca o assunto anterior); empate → o mais longo.
  let melhor: string | null = null;
  let fimMelhor = -1;
  for (const c of candidatos.keys()) {
    if (IGNORAR.has(c) || c.length < 3) continue;
    const re = new RegExp(`(^|\\s)${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`, "g");
    let fim = -1;
    for (const m of p.matchAll(re)) fim = m.index + m[0].length;
    if (fim < 0) continue;
    if (fim > fimMelhor || (fim === fimMelhor && melhor && c.length > melhor.length)) {
      melhor = c;
      fimMelhor = fim;
    }
  }
  if (melhor) return { termo: melhor, ...candidatos.get(melhor)! };
  return null;
}

function termoPedido(p: string): string | null {
  const m = p.match(/\b(?:com|em|no|na|nos|nas|de)\s+([a-z0-9][a-z0-9 ]{1,30}?)(?:\s+(?:este|esse|no|na|em|nos|mes|ano|semana|ultimos|hoje|ontem)\b|\?|$)/);
  return m ? m[1].trim() : null;
}

const limpar = (t: string) =>
  normalizar(t)
    .replace(/[!?.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Responde com os próprios números. `anterior` é a pergunta já entendida antes: assim
 * "e nos últimos 5 dias?" ou "e com uber?" continuam a conversa. `entendida` volta para
 * ser a `anterior` da próxima pergunta.
 */
export function responderLocal(pergunta: string, d: DadosAssistente, anterior?: string): (Resposta & { entendida: string }) | null {
  const p = limpar(pergunta);
  if (!p) return null;
  const direta = responder(p, d);
  if (direta) return { ...direta, entendida: p };
  const ant = anterior ? limpar(anterior) : "";
  if (!ant) return null;
  const combinada = `${temPeriodo(p) ? removerPeriodo(ant) : ant} ${p}`.slice(-400);
  const r = responder(combinada, d);
  return r ? { ...r, entendida: combinada } : null;
}

function responder(p: string, d: DadosAssistente): Resposta | null {
  const per = periodoDaPergunta(p, d.hoje);
  const doPer = filtrarPeriodo(d.movs, per.inicio, per.fim);
  const r = calcularResumo(doPer, d.modo);

  // Quanto posso gastar
  if (/(posso|da pra|consigo) gastar|quanto (eu )?tenho (pra|para) gastar|limite (por )?dia/.test(p)) {
    const pj = d.projecao;
    if (!pj) return { texto: "Ainda não dá para calcular: preciso de alguns dias de lançamentos neste mês." };
    if (pj.porDia === 0)
      return {
        texto: `As contas fixas que faltam (${brl(pj.fixasAPagar)}) já passam do que sobrou no mês. Melhor segurar os gastos até entrar mais dinheiro.`,
      };
    return {
      texto: `Você pode gastar cerca de ${brl(pj.porDia)} por dia nos ${pj.diasRestantes} dias que faltam, sem ficar no vermelho.`,
      itens: [
        `Sobra para o dia a dia: ${brl(pj.livre)}`,
        ...(pj.fixasAPagar ? [`Contas fixas ainda a pagar: ${brl(pj.fixasAPagar)}`] : []),
        `No ritmo atual, o mês fecha com ${brl(pj.saldoFinal)}`,
      ],
    };
  }

  // Quem me deve
  if (/(me deve|me devem|quem deve|estao me devendo|a receber)/.test(p)) {
    const g = agruparPorPessoa(d.espera.filter((m) => m.tipo === "entrada"));
    if (!g.length) return { texto: "Ninguém está te devendo agora (nada a receber na espera)." };
    const alvo = assunto(p, d.espera);
    const um = alvo ? g.find((x) => normalizar(x.nome).includes(alvo.termo)) : null;
    if (um) return { texto: `${um.nome} te deve ${brl(um.total)} (${um.itens.length} ${um.itens.length === 1 ? "lançamento" : "lançamentos"}).` };
    return { texto: `Te devem ${brl(g.reduce((s, x) => s + x.total, 0))} no total.`, itens: g.slice(0, 6).map((x) => `${x.nome}: ${brl(x.total)}`) };
  }

  // Assinaturas
  if (/assinatura|contas? fixas?|mensalidade/.test(p)) {
    const det = detetiveDeAssinaturas(d.movs, d.recorrencias, d.hoje);
    if (!det.assinaturas.length) return { texto: "Não encontrei assinaturas nem contas fixas que se repetem nos seus lançamentos." };
    return {
      texto: `Suas assinaturas e contas fixas somam ${brl(det.totalMensal)} por mês (${brl(det.totalMensal * 12)} por ano).`,
      itens: det.assinaturas.slice(0, 8).map((a) => `${a.descricao}: ${brl(a.valorMensal)}`),
    };
  }

  // Onde cortar
  if (/(cortar|economizar|reduzir|gastar menos|onde (eu )?gasto mais|poupar)/.test(p)) {
    const mes = d.hoje.slice(0, 7);
    const atual = calcularResumo(filtrarPeriodo(d.movs, `${mes}-01`, d.hoje), d.modo);
    const media = new Map<string, number>();
    for (let n = 1; n <= 3; n++) {
      const l = limitesDoMes(deslocarMes(mes, -n));
      calcularResumo(filtrarPeriodo(d.movs, l.inicio, l.fim), d.modo).porCategoria.forEach((c) =>
        media.set(c.categoria, (media.get(c.categoria) ?? 0) + c.total / 3),
      );
    }
    const subiram = atual.porCategoria
      .map((c) => ({ ...c, media: Math.round(media.get(c.categoria) ?? 0) }))
      .filter((c) => c.media > 0 && c.total > c.media * 1.15)
      .sort((a, b) => b.total - b.media - (a.total - a.media));
    const det = detetiveDeAssinaturas(d.movs, d.recorrencias, d.hoje);
    const itens = [
      ...subiram.slice(0, 3).map((c) => `${c.categoria}: ${brl(c.total)} este mês, contra ${brl(c.media)} de média`),
      ...atual.porCategoria
        .filter((c) => !subiram.some((s) => s.categoria === c.categoria))
        .slice(0, Math.max(0, 3 - subiram.length))
        .map((c) => `${c.categoria}: ${brl(c.total)} este mês (uma das maiores)`),
      ...det.parecidas.map((x) => `Serviços de ${x.grupo} repetidos: ${x.nomes.join(", ")} (${brl(x.totalMensal)}/mês)`),
      ...det.aumentos.map((a) => `${a.descricao} ficou mais caro: ${brl(a.de)} → ${brl(a.para)}`),
    ];
    if (!itens.length) return { texto: "Ainda não tenho histórico suficiente para sugerir cortes. Continue lançando por mais um mês." };
    return {
      texto: subiram.length
        ? "Os gastos que mais subiram em relação à sua média, e outros pontos de atenção:"
        : "Onde está a maior parte do dinheiro e pontos de atenção:",
      itens,
    };
  }

  // Maior gasto
  if (/maior(es)? gastos?|gasto mais caro|mais caro/.test(p)) {
    const top = maioresGastos(doPer, d.modo, 3);
    if (!top.length) return { texto: `Não há gastos ${per.rotulo}.` };
    return {
      texto: `Seu maior gasto ${per.rotulo} foi ${top[0].descricao}: ${brl(top[0].valorCentavos)} (dia ${Number(top[0].data!.slice(8))}/${top[0].data!.slice(5, 7)}).`,
      itens: top.slice(1).map((t) => `${t.descricao}: ${brl(t.valorCentavos)}`),
    };
  }

  // Quanto recebi / entrou
  if (/(recebi|entrou|ganhei|minhas entradas|quanto entra)/.test(p)) {
    const alvo = assunto(
      p,
      doPer.filter((m) => m.tipo === "entrada"),
    );
    if (alvo) {
      const total = doPer.filter((m) => m.tipo === "entrada" && alvo.filtro(m)).reduce((s, m) => s + m.valorCentavos, 0);
      return { texto: `Você recebeu ${brl(total)} de ${alvo.nome} ${per.rotulo}.` };
    }
    return { texto: `Entraram ${brl(r.entradas)} ${per.rotulo}.` };
  }

  // Sobrou / saldo
  if (/(sobrou|saldo|economizei|guardei|fechei)/.test(p)) {
    return {
      texto:
        r.saldo >= 0
          ? `Sobraram ${brl(r.saldo)} ${per.rotulo}.`
          : `${per.rotulo.charAt(0).toUpperCase() + per.rotulo.slice(1)} saiu ${brl(-r.saldo)} a mais do que entrou.`,
      itens: [`Entradas: ${brl(r.entradas)}`, `Gastos: ${brl(r.saidas)}`, ...(r.investido ? [`Investido: ${brl(r.investido)}`] : [])],
    };
  }

  // Quanto gastei (com X)
  if (/(gastei|gasto|gastos|paguei|quanto (foi|deu|saiu))/.test(p)) {
    const saidas = doPer.filter((m) => contaComoSaida(m, d.modo));
    const alvo = assunto(
      p,
      d.movs.filter((m) => m.tipo === "saida"),
    );
    if (alvo) {
      const lista = saidas.filter(alvo.filtro);
      const total = lista.reduce((s, m) => s + m.valorCentavos, 0);
      if (!lista.length) return { texto: `Não encontrei gastos com ${alvo.nome} ${per.rotulo}.` };
      return { texto: `Você gastou ${brl(total)} com ${alvo.nome} ${per.rotulo}, em ${lista.length} ${lista.length === 1 ? "vez" : "vezes"}.` };
    }
    const pedido = termoPedido(removerPeriodo(p));
    if (pedido && !/^(este|esse|mes|ano|semana)/.test(pedido))
      return { texto: `Não encontrei lançamentos com "${pedido}". Tente pelo nome da categoria ou como aparece na descrição.` };
    return { texto: `Você gastou ${brl(r.saidas)} ${per.rotulo}.`, itens: r.porCategoria.slice(0, 4).map((c) => `${c.categoria}: ${brl(c.total)}`) };
  }

  return null;
}

/** Resumo compacto dos números para a IA (sem nomes de contas nem observações). */
export function contextoParaIA(d: DadosAssistente): string {
  const mes = d.hoje.slice(0, 7);
  const linhas: string[] = [];
  for (let n = 5; n >= 0; n--) {
    const m = deslocarMes(mes, -n);
    const l = limitesDoMes(m);
    const r = calcularResumo(filtrarPeriodo(d.movs, l.inicio, l.fim), d.modo);
    if (!r.entradas && !r.saidas) continue;
    linhas.push(
      `${nomeMes(m)} ${m.slice(0, 4)}${n === 0 ? " (até hoje)" : ""}: entradas ${brl(r.entradas)}, gastos ${brl(r.saidas)}, investido ${brl(r.investido)}, saldo ${brl(r.saldo)}; categorias: ` +
        r.porCategoria
          .slice(0, 8)
          .map((c) => `${c.categoria} ${brl(c.total)}`)
          .join(", "),
    );
  }
  const recentes = d.movs
    .filter((m) => m.data! >= somarDias(d.hoje, -30))
    .slice(-60)
    .map((m) => `${m.data} ${m.tipo} ${m.descricao}${m.categoria ? ` [${m.categoria}]` : ""} ${brl(m.valorCentavos)}`);
  if (recentes.length) linhas.push("Lançamentos dos últimos 30 dias:", ...recentes);
  const det = detetiveDeAssinaturas(d.movs, d.recorrencias, d.hoje);
  if (det.assinaturas.length) linhas.push(`Assinaturas/contas fixas: ${det.assinaturas.map((a) => `${a.descricao} ${brl(a.valorMensal)}/mês`).join(", ")}`);
  if (d.projecao) linhas.push(`Pode gastar por dia até o fim do mês: ${brl(d.projecao.porDia)}; previsão de fechamento: ${brl(d.projecao.saldoFinal)}`);
  const g = agruparPorPessoa(d.espera.filter((m) => m.tipo === "entrada"));
  if (g.length) linhas.push(`A receber (na espera): ${g.map((x) => `${x.nome} ${brl(x.total)}`).join(", ")}`);
  return linhas.join("\n").replace(/ /g, " ");
}
