// Assistente "Pergunte": responde perguntas comuns com os próprios números, sem IA.
// O que ele não entende pode ir para a IA (se estiver ligada) — ver src/app/acoes-assistente.ts.
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, contaComoSaida, filtrarPeriodo, maioresGastos } from "./calculos";
import { formatarBRL } from "./dinheiro";
import { somarDias } from "./datas";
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

/** "este mês" (padrão), "mês passado", "em novembro", "últimos 3 meses", "este ano", "esta semana", "hoje", "ontem". */
export function periodoDaPergunta(p: string, hoje: string): Periodo {
  const mesAtual = hoje.slice(0, 7);
  if (/\bhoje\b/.test(p)) return { inicio: hoje, fim: hoje, rotulo: "hoje" };
  if (/\bontem\b/.test(p)) {
    const o = somarDias(hoje, -1);
    return { inicio: o, fim: o, rotulo: "ontem" };
  }
  if (/\b(semana|7 dias|sete dias)\b/.test(p)) return { inicio: somarDias(hoje, -6), fim: hoje, rotulo: "nos últimos 7 dias" };
  const ultimos = p.match(/\bultimos?\s+(\d+|dois|tres|quatro|cinco|seis|doze)\s+mes(es)?\b/);
  if (ultimos) {
    const n = { dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, doze: 12 }[ultimos[1]] ?? Number(ultimos[1]);
    const ini = deslocarMes(mesAtual, -(Math.max(1, Math.min(24, n)) - 1));
    return { inicio: `${ini}-01`, fim: hoje, rotulo: `nos últimos ${n} meses` };
  }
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
function assunto(p: string, movs: Movimento[]): { termo: string; filtro: (m: Movimento) => boolean } | null {
  const candidatos = new Map<string, (m: Movimento) => boolean>();
  for (const m of movs) {
    if (m.categoria) candidatos.set(normalizar(m.categoria), (x) => !!x.categoria && normalizar(x.categoria) === normalizar(m.categoria!));
    if (m.pessoa) candidatos.set(normalizar(m.pessoa), (x) => !!x.pessoa && normalizar(x.pessoa) === normalizar(m.pessoa!));
  }
  for (const m of movs) {
    for (const palavra of normalizar(m.descricao).split(/\s+/)) {
      if (palavra.length >= 3 && !candidatos.has(palavra)) candidatos.set(palavra, (x) => normalizar(x.descricao).split(/\s+/).includes(palavra));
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
  ]);
  let melhor: string | null = null;
  for (const c of candidatos.keys()) {
    if (IGNORAR.has(c) || c.length < 3) continue;
    if (new RegExp(`(^|\\s)${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$|\\?)`).test(p) && (!melhor || c.length > melhor.length)) melhor = c;
  }
  if (melhor) return { termo: melhor, filtro: candidatos.get(melhor)! };
  return null;
}

function termoPedido(p: string): string | null {
  const m = p.match(/\b(?:com|em|no|na|nos|nas|de)\s+([a-z0-9][a-z0-9 ]{1,30}?)(?:\s+(?:este|esse|no|na|em|nos|mes|ano|semana|ultimos|hoje|ontem)\b|\?|$)/);
  return m ? m[1].trim() : null;
}

export function responderLocal(pergunta: string, d: DadosAssistente): Resposta | null {
  const p = normalizar(pergunta)
    .replace(/[!?.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!p) return null;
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
      return { texto: `Você recebeu ${brl(total)} de ${alvo.termo} ${per.rotulo}.` };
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
      if (!lista.length) return { texto: `Não encontrei gastos com ${alvo.termo} ${per.rotulo}.` };
      return { texto: `Você gastou ${brl(total)} com ${alvo.termo} ${per.rotulo}, em ${lista.length} ${lista.length === 1 ? "vez" : "vezes"}.` };
    }
    const pedido = termoPedido(p);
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
