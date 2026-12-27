// Assistente "Pergunte": responde perguntas comuns com os próprios números, sem IA.
// O que ele não entende pode ir para a IA (se estiver ligada), em src/app/acoes-assistente.ts.
import type { Movimento } from "./tipos";
import { calcularResumo, filtrarPeriodo } from "./calculos";
import { somarDias } from "./datas";
import { deslocarMes, limitesDoMes, nomeMes } from "./periodo";
import { normalizar } from "./texto";
import { detetiveDeAssinaturas } from "./assinaturas";
import { agruparPorPessoa } from "./cobranca";
import { assunto, limpar, semContar, termoPedido } from "./assistente-assunto";
import { datarMeses, removerPeriodo, temPeriodo, trechoPeriodo } from "./assistente-periodo";
import { brl, lista, montarContexto, type Contexto, type DadosAssistente, type Resposta } from "./assistente-base";
import { podeGastar, fecharMes, assinaturas, ondeCortar } from "./assistente-planejar";
import { comoVaoOsCofrinhos, faturaDoCartao } from "./assistente-planos";
import { comoVaoAsMetas, contasAPagar, quantoGuardado, quemMeDeve } from "./assistente-contas";
import { porcentagem, entreMeses, variosAssuntos, compararPeriodos, diaQueMais, medias } from "./assistente-comparar";
import {
  jaPaguei,
  quantoCusta,
  ultimaVez,
  quantasVezes,
  maiorGasto,
  menorGasto,
  ondeGastoMais,
  listar,
  investi,
  comoEstou,
  recebi,
  sobrou,
  quantoGastei,
} from "./assistente-gastos";
export { periodoDaPergunta } from "./assistente-periodo";
export type { DadosAssistente, Resposta } from "./assistente-base";

/** Perguntas que, numa continuação ("e a média?"), continuam falando do assunto de antes. */
const RE_HERDA =
  /\bmedia\b|\bpor (mes|dia|semana)\b|compar|por cento|porcentagem|percentual|lancamentos|quais|lista|mostr|detalh|ultima vez|quando|quant[ao]s vezes|maior/;

/**
 * Responde com os próprios números. `anterior` é a pergunta já entendida antes: assim
 * "e nos últimos 5 dias?", "e com uber?" ou "e a média?" continuam a conversa. `entendida`
 * volta para ser a `anterior` da próxima pergunta.
 */
export function responderLocal(pergunta: string, d: DadosAssistente, anterior?: string): (Resposta & { entendida: string }) | null {
  const p = datarMeses(limpar(pergunta), d.hoje);
  if (!p) return null;
  const ant = anterior ? datarMeses(limpar(anterior), d.hoje) : "";
  const continua = /^(e|mas|agora|entao)\b/.test(p);

  // "e a média por mês?" depois de "quanto gastei com uber": leva junto o assunto e o período.
  if (ant && continua && RE_HERDA.test(p) && !/\b(total|tudo|geral)\b/.test(p)) {
    const alvo = assunto(p, d.movs) ? null : assunto(ant, d.movs);
    const semFrequencia = p.replace(/\b(por|cada) (mes|dia|semana)\b/g, " ");
    const per = temPeriodo(semFrequencia) ? "" : trechoPeriodo(ant);
    const junta = [p, alvo ? (alvo.termo.startsWith("no ") ? alvo.termo : `com ${alvo.termo}`) : "", per].filter(Boolean).join(" ").slice(0, 400);
    const r = responder(junta, d);
    if (r) return { ...r, entendida: junta };
  }

  const direta = responder(p, d);
  if (direta) return { ...direta, entendida: p };
  // "e no total?" larga o assunto e fica só com o período de antes.
  if (ant && continua && /\b(total|tudo|geral)\b/.test(p)) {
    const junta = `quanto gastei ${temPeriodo(p) ? trechoPeriodo(p) : trechoPeriodo(ant)}`.trim();
    const r = responder(junta, d);
    if (r) return { ...r, entendida: junta };
  }
  const novo = assunto(p, d.movs);
  const desconhecido = novo ? null : termoPedido(p);
  if (ant && continua && desconhecido) return { texto: `Não encontrei lançamentos com "${desconhecido}".`, entendida: ant };
  // Só continua a pergunta anterior se esta trouxer algo novo (um período ou um assunto).
  if (ant && (novo || temPeriodo(p))) {
    // Sem o "e" do começo: "e com uber?" troca o assunto, não soma com o de antes.
    const combinada = `${temPeriodo(p) ? removerPeriodo(ant) : ant} ${p.replace(/^(e|mas|agora|entao) /, "")}`.slice(-400);
    const r = responder(combinada, d);
    if (r) return { ...r, entendida: combinada };
  }
  // Só o assunto, sem verbo: "uber", "mercado mês passado"
  if (!continua) {
    const alvo = assunto(p, d.movs);
    const resto = removerPeriodo(p).replace(/^(com|o|a|no|na|de|do|da) /, "");
    if (alvo && (resto === alvo.termo || normalizar(alvo.nome) === resto)) {
      const tem = (tipo: Movimento["tipo"]) => d.movs.some((m) => m.tipo === tipo && alvo.filtro(m));
      const inteira = `quanto ${tem("entrada") && !tem("saida") ? "recebi de" : "gastei com"} ${p}`;
      const r = responder(inteira, d);
      if (r) return { ...r, entendida: inteira };
    }
  }
  return null;
}

/** Tira da conta o que a pessoa pediu para não contar e responde o resto da pergunta. */
function responder(p: string, d: DadosAssistente): Resposta | null {
  const saidas = d.movs.filter((m) => m.tipo === "saida");
  // "Posso gastar" e contas a pagar não saem dos lançamentos: ali a exceção não valeria.
  const corte = /\b(posso|da pra|da para|devo|pagar)\b/.test(p) ? null : semContar(p, saidas);
  if (!corte) return responderInteira(p, d);
  // Responder com tudo dentro pareceria que a exceção valeu.
  if (!corte.fora.length)
    return { texto: `Não encontrei gastos com "${corte.pedido}" para deixar de fora. Tente o nome da categoria.`, sugestoes: ["Onde gasto mais?"] };
  const movs = d.movs.filter((m) => m.tipo !== "saida" || !corte.fora.some((a) => a.filtro(m)));
  const r = responderInteira(corte.pergunta, { ...d, movs, projecao: null });
  if (!r) return null;
  // O link abriria a lista com tudo, e as próximas perguntas perderiam a exceção.
  return { ...r, texto: `Sem contar ${lista(corte.fora.map((a) => a.nome))}: ${r.texto.charAt(0).toLowerCase()}${r.texto.slice(1)}`, link: undefined };
}

/** Cumprimento e ajuda */
function ajuda({ p }: Contexto): Resposta | null {
  if (
    /^(oi|ola|opa|bom dia|boa tarde|boa noite|ajuda|me ajuda|help)\b|o que (voce|vc) (sabe|faz|consegue|responde)|como (voce|vc|isso) funciona|o que (eu )?posso perguntar/.test(
      p,
    )
  )
    return {
      texto:
        "Oi! Eu respondo com os seus próprios lançamentos. Dá para perguntar por categoria, pessoa, lugar e período, comparar meses, pedir médias e simular um gasto.",
      sugestoes: ["Como estou este mês?", "Posso gastar R$ 200?", "Onde gasto mais?", "Gastei mais que no mês passado?"],
    };
  return null;
}

/** "Apaga o último lançamento": aqui só se pergunta. */
function soRespondo({ p }: Contexto): Resposta | null {
  if (!/^(por favor )?(apag|exclu|delet|cancel|remov|edit|alter|corrig)\w* /.test(p)) return null;
  return {
    texto: "Aqui eu só respondo perguntas, não mudo nada. Para isso, toque no lançamento na lista.",
    link: { href: "/transacoes", rotulo: "Abrir lançamentos" },
  };
}

/** A primeira que entende responde: as mais específicas vêm antes. */
const RESPOSTAS: ((c: Contexto) => Resposta | null)[] = [
  ajuda,
  soRespondo,
  comoVaoAsMetas,
  comoVaoOsCofrinhos,
  faturaDoCartao,
  quantoGuardado,
  podeGastar,
  fecharMes,
  quemMeDeve,
  contasAPagar,
  assinaturas,
  porcentagem,
  entreMeses,
  variosAssuntos,
  jaPaguei,
  quantoCusta,
  compararPeriodos,
  diaQueMais,
  medias,
  ondeCortar,
  ultimaVez,
  quantasVezes,
  maiorGasto,
  menorGasto,
  ondeGastoMais,
  listar,
  investi,
  comoEstou,
  recebi,
  sobrou,
  quantoGastei,
];

function responderInteira(p: string, d: DadosAssistente): Resposta | null {
  const c = montarContexto(p, d);
  for (const responde of RESPOSTAS) {
    const r = responde(c);
    if (r) return r;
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
  const abertas = (d.aPagar ?? []).filter((c) => c.vencimento).slice(0, 30);
  if (abertas.length) linhas.push(`Contas a pagar: ${abertas.map((c) => `${c.descricao} ${brl(c.valorCentavos)} vence ${c.vencimento}`).join(", ")}`);
  const g = agruparPorPessoa([
    ...d.espera.filter((m) => m.tipo === "entrada"),
    ...(d.aReceber ?? []).filter((c) => !d.espera.some((m) => m.id === c.id)).map((c) => ({ ...c, tipo: "entrada" })),
  ]);
  if (g.length) linhas.push(`A receber: ${g.map((x) => `${x.nome} ${brl(x.total)}`).join(", ")}`);
  return linhas.join("\n").replace(/ /g, " ");
}
