// Assistente "Pergunte": responde perguntas comuns com os próprios números, sem IA.
// O que ele não entende pode ir para a IA (se estiver ligada) — ver src/app/acoes-assistente.ts.
import type { ModoCartao, Movimento } from "./tipos";
import { calcularResumo, contaComoSaida, filtrarPeriodo, maioresGastos, topEstabelecimentos } from "./calculos";
import { formatarBRL, variacaoPercentual } from "./dinheiro";
import { diaDaSemana, formatarData, somarDias } from "./datas";
import { deslocarMes, diasNoMes, limitesDoMes, nomeMes } from "./periodo";
import { normalizar } from "./texto";
import { detetiveDeAssinaturas, type RecorrenciaSimples } from "./assinaturas";
import { agruparPorPessoa } from "./cobranca";
import { ocorrenciasNoPeriodo, type Projecao, type RecorrenciaBase } from "./projecao";
import { assunto, assuntosJuntos, limpar, quantia, semContar, termoPedido, type Assunto } from "./assistente-assunto";
import {
  datarMeses,
  mesesCitados,
  mesesPedidos,
  periodoDaPergunta,
  removerPeriodo,
  rotuloDoMes,
  temPeriodo,
  trechoPeriodo,
  type Periodo,
} from "./assistente-periodo";

export { periodoDaPergunta } from "./assistente-periodo";

/** Linha de um gráfico de barras pequeno na resposta. */
export interface Barra {
  nome: string;
  valor: number; // centavos
  detalhe?: string;
}

export interface LancamentoCitado {
  id: string;
  data: string | null;
  descricao: string;
  categoria: string | null;
  tipo: Movimento["tipo"];
  valorCentavos: number;
}

export interface Resposta {
  texto: string;
  itens?: string[];
  barras?: Barra[];
  lancamentos?: LancamentoCitado[];
  /** Abre a tela de lançamentos já filtrada. */
  link?: { href: string; rotulo: string };
  /** Próximas perguntas que fazem sentido depois desta. */
  sugestoes?: string[];
  /** Datas usadas na conta ("01/12/2026 a 12/12/2026"), para conferir. */
  periodo?: string;
}

/** Conta em aberto (ainda não paga), com ou sem vencimento. */
export interface ContaAberta {
  id: string;
  descricao: string;
  valorCentavos: number;
  vencimento: string | null;
}

export interface DadosAssistente {
  movs: Movimento[]; // com data, sem cancelados (desde janeiro do ano passado)
  espera: Movimento[]; // "Na espera"
  recorrencias: (RecorrenciaSimples & Partial<RecorrenciaBase>)[];
  projecao: Projecao | null;
  hoje: string;
  modo: ModoCartao;
  aPagar?: ContaAberta[];
}

const brl = (c: number) => formatarBRL(c);
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const vezes = (n: number) => `${n} ${n === 1 ? "vez" : "vezes"}`;
const soma = (l: { valorCentavos: number }[]) => l.reduce((s, m) => s + m.valorCentavos, 0);
const diaMes = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const porCento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NOS_DIAS = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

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

/** Link para os lançamentos, quando o período cabe num mês só (a tela mostra um mês por vez). */
function linkLancamentos(per: Periodo, alvo: Assunto | null): Resposta["link"] {
  const mes = per.inicio.slice(0, 7);
  if (mes !== per.fim.slice(0, 7) || alvo?.termo.startsWith("no ")) return undefined;
  const q = new URLSearchParams({ mes });
  if (alvo) q.set("q", alvo.nome);
  return { href: `/transacoes?${q}`, rotulo: "Ver lançamentos" };
}

const citar = (l: Movimento[]): LancamentoCitado[] =>
  l.map((m) => ({ id: m.id, data: m.data, descricao: m.descricao, categoria: m.categoria ?? null, tipo: m.tipo, valorCentavos: m.valorCentavos }));

const maisNovos = (l: Movimento[]) => [...l].sort((a, b) => b.data!.localeCompare(a.data!));

const lista = (nomes: string[], liga = "e") => (nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} ${liga} ${nomes.at(-1)}` : (nomes[0] ?? ""));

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

function responderInteira(p: string, d: DadosAssistente): Resposta | null {
  const hoje = d.hoje;
  const mesAtual = hoje.slice(0, 7);
  const nomeAtual = nomeMes(mesAtual).toLowerCase();
  const per = periodoDaPergunta(p, hoje);
  const fimReal = per.fim > hoje ? hoje : per.fim;
  const datas = per.inicio === fimReal ? formatarData(per.inicio) : `${formatarData(per.inicio)} a ${formatarData(fimReal)}`;
  const doPer = filtrarPeriodo(d.movs, per.inicio, per.fim);
  const r = calcularResumo(doPer, d.modo);
  const saidasDe = (l: Movimento[]) => l.filter((m) => contaComoSaida(m, d.modo));
  const alvoGasto = () =>
    assunto(
      p,
      d.movs.filter((m) => m.tipo === "saida"),
    );
  const barrasDe = (n: number) => r.porCategoria.slice(0, n).map((c) => ({ nome: c.categoria, valor: c.total, detalhe: `${porCento(c.total, r.saidas)}%` }));
  const pj = d.projecao;

  // Cumprimento e ajuda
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

  // Quanto posso gastar / posso gastar R$ 200?
  if (/(posso|da pra|da para|consigo|devo|daria pra|daria para) (gastar|comprar|pagar)|quanto (eu )?tenho (pra|para) gastar|limite (por )?dia/.test(p)) {
    if (!pj) return { texto: "Ainda não dá para calcular: preciso de alguns dias de lançamentos neste mês." };
    const dias = `${pj.diasRestantes} ${pj.diasRestantes === 1 ? "dia" : "dias"}`;
    const valor = quantia(p);
    if (valor) {
      const resta = pj.livre - valor;
      if (resta < 0)
        return {
          texto:
            pj.livre > 0
              ? `Melhor não este mês: sobram ${brl(pj.livre)} livres até o fim do mês, e faltariam ${brl(-resta)}.`
              : "Melhor não este mês: já não sobra dinheiro livre depois das contas.",
          sugestoes: ["Em que posso cortar?", "Como vou fechar o mês?"],
        };
      return {
        texto: `Dá, sim. Depois de gastar ${brl(valor)}, ainda sobram ${brl(resta)} para os ${dias} que faltam.`,
        itens: [
          `Por dia, você passa de ${brl(pj.porDia)} para ${brl(Math.floor(resta / pj.diasRestantes))}`,
          ...(pj.aPagar ? [`Já descontei ${brl(pj.aPagar)} de contas que faltam pagar`] : []),
        ],
        sugestoes: ["Quanto posso gastar por dia?", "Como vou fechar o mês?"],
      };
    }
    if (pj.porDia === 0)
      return {
        texto: pj.aPagar
          ? `As contas que faltam (${brl(pj.aPagar)}) já passam do que sobrou no mês. Melhor segurar os gastos até entrar mais dinheiro.`
          : "O que entrou no mês já foi todo usado. Melhor segurar os gastos até entrar mais dinheiro.",
        sugestoes: ["Em que posso cortar?", "Quem me deve?"],
      };
    return {
      texto: `Você pode gastar cerca de ${brl(pj.porDia)} por dia ${pj.diasRestantes === 1 ? "no dia que falta" : `nos ${dias} que faltam`}, sem ficar no vermelho.`,
      itens: [
        `Sobra para o dia a dia: ${brl(pj.livre)}`,
        ...(pj.aPagar ? [`Contas ainda a pagar: ${brl(pj.aPagar)}`] : []),
        `No ritmo atual, o mês fecha com ${brl(pj.saldoFinal)}`,
      ],
      sugestoes: ["Posso gastar R$ 200?", "Em que posso cortar?", "O que tenho para pagar?"],
    };
  }

  // Como o mês vai fechar
  if (/vou fechar|vai fechar|fechar o mes|previsao|vai sobrar|vou terminar|no vermelho|(fim|final) do mes/.test(p)) {
    if (!pj) return { texto: "Ainda não dá para prever: preciso de alguns dias de lançamentos neste mês." };
    const neg = pj.primeiroNegativo;
    return {
      texto:
        pj.saldoFinal >= 0
          ? `No ritmo atual, ${nomeAtual} fecha com sobra de ${brl(pj.saldoFinal)}.`
          : `No ritmo atual, ${nomeAtual} fecha no vermelho em ${brl(-pj.saldoFinal)}.`,
      itens: [
        ...(neg ? [`O saldo fica negativo no dia ${neg.dia}${neg.causa ? `, com ${neg.causa.descricao}` : ""}`] : []),
        ...(pj.aPagar ? [`Contas a pagar: ${brl(pj.aPagar)}`] : []),
        ...(pj.aReceber ? [`A receber: ${brl(pj.aReceber)}`] : []),
        ...(pj.porDia ? [`Dá para gastar até ${brl(pj.porDia)} por dia sem ficar no vermelho`] : []),
      ],
      sugestoes: ["Posso gastar R$ 200?", "Em que posso cortar?", "O que tenho para pagar?"],
    };
  }

  // Quem me deve
  if (/(me deve|me devem|quem deve|me devendo|a receber)/.test(p)) {
    const g = agruparPorPessoa(d.espera.filter((m) => m.tipo === "entrada"));
    if (!g.length) return { texto: "Ninguém está te devendo agora (nada a receber na espera)." };
    const alvo = assunto(p, d.espera);
    const um = alvo ? g.find((x) => normalizar(x.nome).includes(alvo.termo)) : null;
    const link = { href: "/transacoes?fila=espera", rotulo: "Abrir Na espera" };
    if (um) return { texto: `${um.nome} te deve ${brl(um.total)} (${um.itens.length} ${um.itens.length === 1 ? "lançamento" : "lançamentos"}).`, link };
    return {
      texto: `Te devem ${brl(g.reduce((s, x) => s + x.total, 0))} no total.`,
      barras: g.slice(0, 6).map((x) => ({ nome: x.nome, valor: x.total })),
      link,
    };
  }

  // O que tenho para pagar
  if (
    /\b(devo|devendo)\b|a pagar|(tenho|falta|preciso) (que |pra |para |de )?pagar|\bvence(m|r|ndo)?\b|vencid[oa]s?|proximas contas|boletos (em )?aberto/.test(p)
  ) {
    const fimMes = limitesDoMes(mesAtual).fim;
    const abertas = (d.aPagar ?? []).filter((c) => !c.vencimento || c.vencimento <= fimMes);
    const ids = new Set((d.aPagar ?? []).map((c) => c.id));
    const fixas = ocorrenciasNoPeriodo(
      d.recorrencias.filter((x): x is RecorrenciaSimples & RecorrenciaBase => !!x.proximaData),
      hoje,
      fimMes,
    ).filter((e) => e.tipo !== "entrada");
    const linhas: { nome: string; valor: number; data: string | null }[] = [
      ...abertas.map((c) => ({ nome: c.descricao, valor: c.valorCentavos, data: c.vencimento })),
      ...d.espera.filter((m) => m.tipo === "saida" && !ids.has(m.id)).map((m) => ({ nome: m.descricao, valor: m.valorCentavos, data: null })),
      ...fixas.map((e) => ({ nome: e.descricao, valor: e.valorCentavos, data: e.data })),
    ].sort((a, b) => (a.data ?? "9").localeCompare(b.data ?? "9"));
    if (!linhas.length)
      return {
        texto: "Nada a pagar por enquanto: não há contas em aberto nem contas fixas até o fim do mês.",
        sugestoes: ["Quanto posso gastar por dia?"],
      };
    const venceu = (l: { data: string | null }) => !!l.data && l.data < hoje;
    const atrasadas = linhas.filter(venceu).length;
    return {
      texto:
        `Você tem ${brl(linhas.reduce((s, l) => s + l.valor, 0))} para pagar até o fim do mês.` +
        (atrasadas ? ` ${atrasadas === 1 ? "Uma conta já venceu" : `${atrasadas} contas já venceram`}.` : ""),
      itens: [
        ...linhas.slice(0, 8).map((l) => `${l.nome}: ${brl(l.valor)}${l.data ? ` (${venceu(l) ? "venceu" : "dia"} ${diaMes(l.data)})` : ""}`),
        ...(linhas.length > 8 ? [`e mais ${linhas.length - 8}`] : []),
      ],
      link: abertas.length ? { href: "/transacoes?fila=abertos", rotulo: "Ver contas em aberto" } : undefined,
      sugestoes: ["Quanto posso gastar por dia?", "Como vou fechar o mês?"],
    };
  }

  // Assinaturas (menos "quanto gastei com assinaturas em tal mês", que é a categoria)
  if (/assinatura|contas? fixas?|mensalidade/.test(p) && !(/gastei|paguei/.test(p) && normalizar(alvoGasto()?.nome ?? "").startsWith("assinatura"))) {
    const det = detetiveDeAssinaturas(d.movs, d.recorrencias, hoje);
    if (!det.assinaturas.length) return { texto: "Não encontrei assinaturas nem contas fixas que se repetem nos seus lançamentos." };
    return {
      texto: `Suas assinaturas e contas fixas somam ${brl(det.totalMensal)} por mês (${brl(det.totalMensal * 12)} por ano).`,
      barras: det.assinaturas.slice(0, 8).map((a) => ({ nome: a.descricao, valor: a.valorMensal })),
      itens: det.aumentos.slice(0, 2).map((a) => `${a.descricao} ficou mais caro: ${brl(a.de)} → ${brl(a.para)}`),
      sugestoes: ["Em que posso cortar?", "O que tenho para pagar?"],
    };
  }

  // Quanto por cento
  if (/por cento|porcentagem|percentual/.test(p)) {
    const alvo = alvoGasto();
    if (alvo) {
      const total = soma(saidasDe(doPer).filter(alvo.filtro));
      return {
        texto: `${alvo.nome} foi ${porCento(total, r.saidas)}% dos seus gastos ${per.rotulo} (${brl(total)} de ${brl(r.saidas)}).`,
        itens: r.entradas > 0 ? [`E ${porCento(total, r.entradas)}% do que entrou`] : undefined,
        periodo: datas,
      };
    }
    if (r.entradas <= 0) return { texto: `Não entrou dinheiro ${per.rotulo}, então não dá para calcular a porcentagem.`, periodo: datas };
    return {
      texto: `Você gastou ${porCento(r.saidas, r.entradas)}% do que entrou ${per.rotulo}.`,
      barras: r.porCategoria.slice(0, 5).map((c) => ({ nome: c.categoria, valor: c.total, detalhe: `${porCento(c.total, r.entradas)}%` })),
      periodo: datas,
    };
  }

  // "Gastei mais em novembro ou dezembro?"
  if (/\b(mais|menos)\b/.test(p) && /\bou\b/.test(p) && new Set(mesesCitados(p, hoje)).size === 2) {
    const c = comparar(p, d, per, alvoGasto());
    const [a, b] = c.barras ?? [];
    if (!a || a.valor === b.valor) return c;
    const maior = a.valor > b.valor === /\bmais\b/.test(p) ? a : b;
    return { ...c, texto: `Foi em ${maior.nome.toLowerCase()}. ${c.texto}` };
  }

  // Dois ou mais assuntos: "uber ou ifood" compara, "lazer e transporte" soma.
  if (/gast|pagu|quanto (foi|deu|saiu)/.test(p) && !/\bmedia\b|por cento|compar|quando|ultima/.test(p) && quantia(p) === null) {
    const juntos = assuntosJuntos(
      p,
      d.movs.filter((m) => m.tipo === "saida"),
    );
    if (juntos.length) {
      const doAlvo = saidasDe(doPer).filter((m) => juntos.some((a) => a.filtro(m)));
      const barras = juntos.map((a) => ({ nome: a.nome, valor: soma(doAlvo.filter(a.filtro)) })).sort((a, b) => b.valor - a.valor);
      const nomes = juntos.map((a) => a.nome);
      if (!doAlvo.length) return { texto: `Não encontrei gastos com ${lista(nomes, "nem")} ${per.rotulo}.`, periodo: datas };
      if (/\bou\b/.test(p)) {
        const [primeiro, segundo] = /\bmenos\b/.test(p) ? [...barras].reverse() : barras;
        return {
          texto:
            primeiro.valor === segundo.valor
              ? `Deu no mesmo ${per.rotulo}: ${brl(primeiro.valor)} com cada um.`
              : `Foi com ${primeiro.nome}: ${brl(primeiro.valor)} ${per.rotulo}, contra ${brl(segundo.valor)} com ${segundo.nome}.`,
          barras,
          periodo: datas,
        };
      }
      return { texto: `Você gastou ${brl(soma(doAlvo))} com ${lista(nomes)} ${per.rotulo}, em ${vezes(doAlvo.length)}.`, barras, periodo: datas };
    }
  }

  // "Já paguei o aluguel?" pede sim ou não.
  if (/^(eu )?(ja )?paguei\b|^ja (foi|esta) pag/.test(p) && !/quanto/.test(p)) {
    const alvo = alvoGasto();
    if (alvo) {
      const feitos = maisNovos(saidasDe(d.movs).filter((m) => m.data! <= hoje && alvo.filtro(m)));
      const no = feitos.find((m) => m.data! >= per.inicio && m.data! <= per.fim);
      if (no) return { texto: `Sim, ${alvo.nome} foi pago em ${diaMes(no.data!)}: ${brl(no.valorCentavos)}.`, periodo: datas };
      const antes = feitos[0];
      return {
        texto: `Não achei pagamento de ${alvo.nome} ${per.rotulo}.${antes ? ` O último foi em ${formatarData(antes.data!)}: ${brl(antes.valorCentavos)}.` : ""}`,
        periodo: datas,
        sugestoes: ["O que tenho para pagar?"],
      };
    }
  }

  // Comparar períodos
  const ganhoContraGasto = /(mais|menos) (do )?que (eu )?(ganh|receb|entr)/.test(p);
  if (
    !ganhoContraGasto &&
    quantia(p) === null &&
    /compar|(?<!onde .*|que .*)gast(ando|ei) (muito|demais|pouco|bem)\b|(mais|menos) (do )?que\b|diferenca|em relacao|\baument|\bdiminu|\bsubi(u|ram)\b|\bcai(u|ram)\b|\bversus\b|\bvs\b/.test(
      p,
    )
  )
    return comparar(p, d, per, alvoGasto());

  // Dia, dia da semana ou mês em que mais gastou
  const queDia = p.match(/\b(?:que|qual|quais)\s+(?:foi\s+)?(?:o\s+|os\s+)?(dias? da semana|dia|mes)\b/);
  if (queDia && /\bmais\b|maior/.test(p)) return diaQueMaisGastou(p, d, per, queDia[1], alvoGasto());

  // Médias
  if (/\bmedia\b|em media|costumo|\b(por|cada) (mes|dia|semana)\b|mensalmente/.test(p)) return media(p, d, per);

  // Onde cortar
  if (/(cortar|economizar|reduzir|gastar menos|poupar)/.test(p)) {
    const atual = calcularResumo(filtrarPeriodo(d.movs, `${mesAtual}-01`, hoje), d.modo);
    const medias = new Map<string, number>();
    for (let n = 1; n <= 3; n++) {
      const l = limitesDoMes(deslocarMes(mesAtual, -n));
      calcularResumo(filtrarPeriodo(d.movs, l.inicio, l.fim), d.modo).porCategoria.forEach((c) =>
        medias.set(c.categoria, (medias.get(c.categoria) ?? 0) + c.total / 3),
      );
    }
    const subiram = atual.porCategoria
      .map((c) => ({ ...c, media: Math.round(medias.get(c.categoria) ?? 0) }))
      .filter((c) => c.media > 0 && c.total > c.media * 1.15)
      .sort((a, b) => b.total - b.media - (a.total - a.media));
    const det = detetiveDeAssinaturas(d.movs, d.recorrencias, hoje);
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
      sugestoes: ["Quais são minhas assinaturas?", "Qual meu maior gasto?", "Quanto posso gastar por dia?"],
    };
  }

  // Última vez
  if (/ultima vez|ultimo (gasto|pagamento|lancamento)|ultima compra|\bquando (foi|eu|comprei|paguei|gastei|recebi)/.test(p)) {
    const alvo = assunto(p, d.movs);
    const pedido = alvo ? null : termoPedido(p);
    if (pedido) return { texto: `Não encontrei lançamentos com "${pedido}".` };
    const l = maisNovos(d.movs.filter((m) => m.tipo !== "transferencia" && (!alvo || alvo.filtro(m))));
    if (!l.length) return { texto: "Ainda não há lançamentos." };
    const dias = diasEntre(l[0].data!, hoje);
    const quando = dias === 0 ? "hoje" : dias === 1 ? "ontem" : `em ${diaMes(l[0].data!)}, há ${dias} dias`;
    return {
      texto: `${alvo ? `A última vez com ${alvo.nome}` : "O último lançamento"} foi ${quando}: ${brl(l[0].valorCentavos)}.`,
      lancamentos: citar(l.slice(0, 4)),
    };
  }

  // Quantas vezes
  if (/quant[ao]s (vezes|gastos|compras|lancamentos|corridas|pedidos|viagens)/.test(p) || (/^quant[ao]s (?!reais|dias|meses|semanas)/.test(p) && alvoGasto())) {
    const alvo = assunto(p.replace(/quant[ao]s (vezes|gastos|compras|lancamentos|corridas|pedidos|viagens)?/, " "), d.movs);
    const l = doPer.filter((m) => (alvo ? alvo.filtro(m) && m.tipo !== "transferencia" : contaComoSaida(m, d.modo)));
    if (!l.length) return { texto: `Nenhuma vez ${per.rotulo}.`, periodo: datas };
    return {
      texto: `${alvo ? `${alvo.nome}: ${vezes(l.length)}` : `Você fez ${l.length} ${l.length === 1 ? "gasto" : "gastos"}`} ${per.rotulo}, somando ${brl(soma(l))}.`,
      itens: l.length > 1 ? [`Em média, ${brl(Math.round(soma(l) / l.length))} por vez`] : undefined,
      link: linkLancamentos(per, alvo),
      periodo: datas,
    };
  }

  // Maior gasto
  if (/maior(es)? (gasto|compra|despesa)s?|(gasto|compra)s? mais car[oa]s?|mais caro/.test(p)) {
    const alvo = alvoGasto();
    const top = maioresGastos(alvo ? doPer.filter(alvo.filtro) : doPer, d.modo, 5);
    const com = alvo ? ` com ${alvo.nome}` : "";
    if (!top.length) return { texto: `Não há gastos${com} ${per.rotulo}.`, periodo: datas };
    return {
      texto: `Seu maior gasto${com} ${per.rotulo} foi ${top[0].descricao}: ${brl(top[0].valorCentavos)} (dia ${diaMes(top[0].data!)}).`,
      lancamentos: top.length > 1 ? citar(top) : undefined,
      periodo: datas,
      sugestoes: ["Onde gasto mais?", "E no mês passado?"],
    };
  }

  // Menor gasto
  if (/menor(es)? (gasto|compra|despesa)s?|mais barat[oa]/.test(p) && quantia(p) === null) {
    const alvo = alvoGasto();
    const l = saidasDe(doPer)
      .filter((m) => !alvo || alvo.filtro(m))
      .sort((a, b) => a.valorCentavos - b.valorCentavos);
    const com = alvo ? ` com ${alvo.nome}` : "";
    if (!l.length) return { texto: `Não há gastos${com} ${per.rotulo}.`, periodo: datas };
    return {
      texto: `Seu menor gasto${com} ${per.rotulo} foi ${l[0].descricao}: ${brl(l[0].valorCentavos)} (dia ${diaMes(l[0].data!)}).`,
      lancamentos: l.length > 1 ? citar(l.slice(0, 5)) : undefined,
      periodo: datas,
    };
  }

  // Onde gasto mais
  if (
    !ganhoContraGasto &&
    /(onde|(com|em|no) (o )?que|qua(l|is) (a )?categorias?).*(gast|dinheiro|mais)|(pra|para) onde (foi|vai)|gast\w* mais\b|por categoria|\bcategorias\b|ranking/.test(
      p,
    )
  ) {
    if (!r.porCategoria.length) return { texto: `Não há gastos ${per.rotulo}.`, periodo: datas };
    const top = r.porCategoria[0];
    return {
      texto: `${maiuscula(per.rotulo)}, o que mais pesou foi ${top.categoria}: ${brl(top.total)}, ${porCento(top.total, r.saidas)}% dos gastos.`,
      barras: barrasDe(6),
      itens: topEstabelecimentos(doPer, d.modo)
        .slice(0, 3)
        .map((l) => `${l.nome}: ${brl(l.total)} em ${vezes(l.quantidade)}`),
      periodo: datas,
      sugestoes: [`Compare ${top.categoria} com o mês passado`, "Em que posso cortar?", "Em que dia gastei mais?"],
    };
  }

  // Lista de lançamentos
  const NOMES_LISTA = "(?:gastos|compras|lancamentos|entradas|recebimentos)";
  const recentes = new RegExp(`ultim[oa]s (\\d+ )?${NOMES_LISTA}`).test(p) && !temPeriodo(p);
  const comLimite = quantia(p) !== null && /\b(gasto|compra|lancamento|entrada)s?\b.*\b(maior|menor|acima|abaixo|mais de|menos de)/.test(p);
  if (
    recentes ||
    comLimite ||
    new RegExp(
      `\\b(quais|liste|listar|lista|mostr\\w*|extrato|detalh\\w*)\\b|ultim[oa]s (\\d+ )?${NOMES_LISTA}|\\bo que (eu )?(comprei|gastei|paguei|recebi)|\\b${NOMES_LISTA} (acima|maiores|abaixo|menores|mais|menos)\\b`,
    ).test(p)
  ) {
    const alvo = assunto(p.replace(new RegExp(`\\b(ultim[oa]s )?(\\d+ )?${NOMES_LISTA}\\b`, "g"), " ").replace(/\s+/g, " "), d.movs);
    const entradas = /entrada|receb/.test(p);
    const gastos = !entradas && /gast|compr|pag/.test(p);
    const lim = quantia(p);
    const abaixo = /abaixo|menos (de|que)|\bmenor(es)?\b/.test(p);
    const l = maisNovos(
      (recentes ? d.movs : doPer).filter(
        (m) =>
          m.tipo !== "transferencia" &&
          (entradas ? m.tipo === "entrada" : gastos ? contaComoSaida(m, d.modo) : true) &&
          (!alvo || alvo.filtro(m)) &&
          (lim === null || (abaixo ? m.valorCentavos <= lim : m.valorCentavos >= lim)),
      ),
    );
    const tipo = entradas ? "entradas" : gastos ? "gastos" : "lançamentos";
    const quem = `${tipo}${alvo ? ` com ${alvo.nome}` : ""}${lim === null ? "" : ` ${abaixo ? "até" : "a partir de"} ${brl(lim)}`}`;
    if (!l.length) return { texto: recentes ? `Não há ${quem}.` : `Não há ${quem} ${per.rotulo}.`, periodo: recentes ? undefined : datas };
    const mostrar = l.slice(0, 8);
    // Entradas e gastos misturados não se somam.
    const total =
      new Set(mostrar.map((m) => m.tipo)).size === 1 && (entradas || gastos || l.every((m) => m.tipo === l[0].tipo)) ? `, somando ${brl(soma(l))}` : "";
    return {
      texto: recentes
        ? `${entradas ? "Suas últimas" : "Seus últimos"} ${quem}:`
        : `${maiuscula(quem)} ${per.rotulo}: ${l.length}${total}.${l.length > mostrar.length ? ` Os ${mostrar.length} mais recentes:` : ""}`,
      lancamentos: citar(mostrar),
      link: recentes ? { href: "/transacoes", rotulo: "Ver lançamentos" } : linkLancamentos(per, alvo),
      periodo: recentes ? undefined : datas,
    };
  }

  // Quanto investi
  if (/\b(investi|investido|investimentos?|aportei|aportes?)\b/.test(p))
    return { texto: r.investido ? `Você investiu ${brl(r.investido)} ${per.rotulo}.` : `Nenhum investimento lançado ${per.rotulo}.`, periodo: datas };

  // Como estou
  if (/\b(resumo|balanco|situacao|visao geral)\b|\bcomo (eu )?(que )?(estou|to|ta|esta|estao|vai|vao|foi|foram|anda|andam|ficou)\b/.test(p)) {
    if (!r.entradas && !r.saidas) return { texto: `Não há lançamentos ${per.rotulo}.`, periodo: datas };
    const mesAntes = deslocarMes(mesAtual, -1);
    const esteMes = per.rotulo === "este mês";
    const antes = mesmosDias(mesAntes, hoje);
    const v = esteMes ? variacaoPercentual(r.saidas, calcularResumo(filtrarPeriodo(d.movs, antes.inicio, antes.fim), d.modo).saidas) : null;
    return {
      texto:
        `${maiuscula(per.rotulo)} entraram ${brl(r.entradas)} e saíram ${brl(r.saidas)}${r.investido ? `, com ${brl(r.investido)} investidos` : ""}. ` +
        (r.saldo >= 0 ? `Sobram ${brl(r.saldo)}.` : `Faltam ${brl(-r.saldo)} para fechar a conta.`),
      barras: barrasDe(4),
      itens: [
        ...(v ? [`Gastos ${Math.abs(v)}% ${v > 0 ? "acima" : "abaixo"} dos mesmos dias de ${nomeMes(mesAntes).toLowerCase()}`] : []),
        ...(esteMes && pj?.porDia ? [`Dá para gastar ${brl(pj.porDia)} por dia até o fim do mês`] : []),
      ],
      periodo: datas,
      sugestoes: ["Gastei mais que no mês passado?", "Em que posso cortar?", "Como vou fechar o mês?"],
    };
  }

  // Quanto recebi / entrou
  if (!ganhoContraGasto && /(recebi|entrou|entraram|ganhei|minhas entradas|quanto entra)/.test(p)) {
    const entradas = doPer.filter((m) => m.tipo === "entrada");
    const alvo = assunto(p, entradas);
    if (alvo)
      return {
        texto: `Você recebeu ${brl(soma(entradas.filter(alvo.filtro)))} de ${alvo.nome} ${per.rotulo}.`,
        link: linkLancamentos(per, alvo),
        periodo: datas,
      };
    const maiores = [...entradas].sort((a, b) => b.valorCentavos - a.valorCentavos).slice(0, 4);
    return {
      texto: `Entraram ${brl(r.entradas)} ${per.rotulo}.`,
      lancamentos: maiores.length > 1 ? citar(maiores) : undefined,
      periodo: datas,
      sugestoes: ["Quanto sobrou?", "E no mês passado?", "Quem me deve?"],
    };
  }

  // Sobrou / saldo
  if (ganhoContraGasto || /(sobrou|sobraram|saldo|economizei|guardei|fechei)|^quanto (eu )?(ainda )?tenho$/.test(p)) {
    return {
      texto: r.saldo >= 0 ? `Sobraram ${brl(r.saldo)} ${per.rotulo}.` : `${maiuscula(per.rotulo)} saiu ${brl(-r.saldo)} a mais do que entrou.`,
      itens: [`Entradas: ${brl(r.entradas)}`, `Gastos: ${brl(r.saidas)}`, ...(r.investido ? [`Investido: ${brl(r.investido)}`] : [])],
      periodo: datas,
      sugestoes: ["E no mês passado?", "Como vou fechar o mês?"],
    };
  }

  // Quanto gastei (com X)
  if (/(gastei|gasto|gastos|paguei|quanto (foi|deu|saiu))/.test(p)) {
    const alvo = alvoGasto();
    if (alvo) {
      const lista = saidasDe(doPer).filter(alvo.filtro);
      if (!lista.length)
        return {
          texto: `Não encontrei gastos com ${alvo.nome} ${per.rotulo}.`,
          periodo: datas,
          sugestoes: ["E nos últimos 3 meses?", "E a média por mês?"],
        };
      return {
        texto: `Você gastou ${brl(soma(lista))} com ${alvo.nome} ${per.rotulo}, em ${vezes(lista.length)}.`,
        lancamentos: lista.length > 1 ? citar(maisNovos(lista).slice(0, 4)) : undefined,
        link: linkLancamentos(per, alvo),
        periodo: datas,
        sugestoes: [per.rotulo === "este mês" ? "E no mês passado?" : "E este mês?", "E a média por mês?", "E comparado ao mês passado?"],
      };
    }
    const pedido = termoPedido(p);
    if (pedido)
      return {
        texto: `Não encontrei lançamentos com "${pedido}". Tente pelo nome da categoria ou como aparece na descrição.`,
        sugestoes: ["Onde gasto mais?", "Mostre meus últimos gastos"],
      };
    return {
      texto: `Você gastou ${brl(r.saidas)} ${per.rotulo}.`,
      barras: barrasDe(5),
      link: linkLancamentos(per, null),
      periodo: datas,
      sugestoes: ["Gastei mais que no mês passado?", "Qual meu maior gasto?", "Em que posso cortar?"],
    };
  }

  return null;
}

/** Do dia 1 até o mesmo dia de hoje, em outro mês (para comparar um mês pela metade com justiça). */
function mesmosDias(mes: string, hoje: string): { inicio: string; fim: string } {
  const dia = Math.min(Number(hoje.slice(8)), diasNoMes(mes));
  return { inicio: `${mes}-01`, fim: `${mes}-${String(dia).padStart(2, "0")}` };
}

/** Compara dois meses (ou um período com o anterior do mesmo tamanho), no total ou num assunto só. */
function comparar(p: string, d: DadosAssistente, per: Periodo, alvo: Assunto | null): Resposta {
  const { hoje } = d;
  const mesAtual = hoje.slice(0, 7);
  const citados = [...new Set([...mesesCitados(p, hoje), ...(/\b(mes passado|ultimo mes|mes anterior)\b/.test(p) ? [deslocarMes(mesAtual, -1)] : [])])];

  type Lado = { inicio: string; fim: string; nome: string };
  const inteiro = (m: string): Lado => ({ ...limitesDoMes(m), nome: maiuscula(rotuloDoMes(m, hoje)) });
  const parcial = (m: string): Lado => {
    const l = mesmosDias(m, hoje);
    return { ...l, nome: `${maiuscula(rotuloDoMes(m, hoje))} até dia ${Number(l.fim.slice(8))}` };
  };
  // Se um dos lados é o mês atual, ainda pela metade, compara os mesmos dias.
  const meses = (a: string, b: string): [Lado, Lado] => (a === mesAtual || b === mesAtual ? [parcial(a), parcial(b)] : [inteiro(a), inteiro(b)]);

  const mesPer = per.inicio.slice(0, 7);
  const umMesInteiro = per.inicio === `${mesPer}-01` && per.fim === limitesDoMes(mesPer).fim;
  let a: Lado;
  let b: Lado;
  if (citados.length >= 2) [b, a] = meses(...(citados.slice(0, 2).sort() as [string, string]));
  else if (citados.length === 1 && citados[0] !== mesAtual) [a, b] = meses(mesAtual, citados[0]);
  else if (umMesInteiro) [a, b] = meses(mesPer, deslocarMes(mesPer, -1));
  else {
    // Semana, dias ou ano: contra o período de mesmo tamanho logo antes.
    const fim = per.fim > hoje ? hoje : per.fim;
    const dias = diasEntre(per.inicio, fim) + 1;
    a = { inicio: per.inicio, fim, nome: maiuscula(per.rotulo.replace(/^(nos|nas|no|na|em) /, "")) };
    b = { inicio: somarDias(per.inicio, -dias), fim: somarDias(per.inicio, -1), nome: "Período anterior" };
  }

  const de = (l: Lado) => filtrarPeriodo(d.movs, l.inicio, l.fim);
  const [ra, rb] = [calcularResumo(de(a), d.modo), calcularResumo(de(b), d.modo)];
  const total = (l: Lado, r: typeof ra) => (alvo ? soma(de(l).filter((m) => contaComoSaida(m, d.modo) && alvo.filtro(m))) : r.saidas);
  const [va, vb] = [total(a, ra), total(b, rb)];
  const com = alvo ? ` com ${alvo.nome}` : "";
  const periodo = `${diaMes(a.inicio)} a ${formatarData(a.fim)} × ${diaMes(b.inicio)} a ${formatarData(b.fim)}`;
  if (!va && !vb) return { texto: `Não há gastos${com} em nenhum dos dois períodos.`, periodo };
  if (!de(b).length)
    return {
      texto: `Ainda não dá para comparar: não há lançamentos de ${formatarData(b.inicio)} a ${formatarData(b.fim)}. No outro período você gastou ${brl(va)}${com}.`,
      sugestoes: ["Onde gasto mais?", "Em que dia gastei mais?"],
    };
  const v = variacaoPercentual(va, vb);
  const dif = va - vb;

  let itens: string[] | undefined;
  if (!alvo) {
    const antes = new Map(rb.porCategoria.map((c) => [c.categoria, c.total]));
    const agora = new Map(ra.porCategoria.map((c) => [c.categoria, c.total]));
    itens = [...new Set([...antes.keys(), ...agora.keys()])]
      .map((c) => ({ c, dif: (agora.get(c) ?? 0) - (antes.get(c) ?? 0) }))
      .filter((x) => x.dif !== 0)
      .sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif))
      .slice(0, 4)
      .map((x) => `${x.c}: ${brl(Math.abs(x.dif))} a ${x.dif > 0 ? "mais" : "menos"}`);
  }
  return {
    texto:
      dif === 0
        ? `Deu no mesmo: ${brl(va)}${com} nos dois períodos.`
        : `Você gastou ${brl(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"}${com}${v === null ? "" : ` (${Math.abs(v)}%)`}: ${brl(va)} contra ${brl(vb)}.`,
    barras: [
      { nome: a.nome, valor: va },
      { nome: b.nome, valor: vb },
    ],
    itens,
    periodo,
    sugestoes: ["Em que posso cortar?", "Onde gasto mais?", alvo ? "E a média por mês?" : "Qual minha média por mês?"],
  };
}

/** "Em que dia gastei mais?", "qual dia da semana…", "em que mês…" */
function diaQueMaisGastou(p: string, d: DadosAssistente, per: Periodo, pedido: string, alvo: Assunto | null): Resposta {
  const { hoje } = d;
  const unidade = pedido.includes("semana") ? "semana" : pedido === "mes" ? "mes" : "dia";
  // Sem período na pergunta: mês olha 12 meses, dia da semana olha 90 dias, dia olha este mês.
  const semPeriodo = !temPeriodo(p.replace(/\b(dias? da semana|que mes|qual (foi )?(o )?mes)\b/g, " "));
  const [movs, rotulo] =
    semPeriodo && unidade === "mes"
      ? [filtrarPeriodo(d.movs, `${deslocarMes(hoje.slice(0, 7), -11)}-01`, hoje), "nos últimos 12 meses"]
      : semPeriodo && unidade === "semana"
        ? [filtrarPeriodo(d.movs, somarDias(hoje, -89), hoje), "nos últimos 90 dias"]
        : [filtrarPeriodo(d.movs, per.inicio, per.fim), per.rotulo];
  const grupos = new Map<string, number>();
  for (const m of movs) {
    if (!contaComoSaida(m, d.modo) || (alvo && !alvo.filtro(m))) continue;
    const k = unidade === "semana" ? String(diaDaSemana(m.data!)) : unidade === "mes" ? m.data!.slice(0, 7) : m.data!;
    grupos.set(k, (grupos.get(k) ?? 0) + m.valorCentavos);
  }
  const ordem = [...grupos].sort((a, b) => b[1] - a[1]);
  const com = alvo ? ` com ${alvo.nome}` : "";
  if (!ordem.length) return { texto: `Não há gastos${com} ${rotulo}.` };
  const nome = (k: string) =>
    unidade === "semana" ? DIAS_SEMANA[Number(k)] : unidade === "mes" ? rotuloDoMes(k, hoje) : `${diaMes(k)}, ${DIAS_SEMANA[diaDaSemana(k)]}`;
  const [k, total] = ordem[0];
  const quando = unidade === "semana" ? NOS_DIAS[Number(k)] : unidade === "mes" ? `em ${nome(k)}` : `no dia ${diaMes(k)}, ${DIAS_SEMANA[diaDaSemana(k)]}`;
  return {
    texto: `${maiuscula(rotulo)}, você gastou mais${com} ${quando}: ${brl(total)}.`,
    barras: ordem.slice(0, 7).map(([x, v]) => ({ nome: maiuscula(nome(x)), valor: v })),
  };
}

/** Média por mês (padrão), por semana ou por dia, no total ou num assunto só. */
function media(p: string, d: DadosAssistente, per: Periodo): Resposta {
  const { hoje } = d;
  const mesAtual = hoje.slice(0, 7);
  const entradas = /receb|ganh|entra|renda|salario/.test(p);
  const base = d.movs.filter((m) => (entradas ? m.tipo === "entrada" && !m.reembolsoDeId : contaComoSaida(m, d.modo)));
  const alvo = assunto(p.replace(/\b(por|cada) (mes|dia|semana)\b/g, " ").replace(/\s+/g, " "), base);
  const movs = alvo ? base.filter(alvo.filtro) : base;
  const verbo = `${entradas ? "recebe" : "gasta"}${alvo ? ` ${entradas ? "de" : "com"} ${alvo.nome}` : ""}`;

  if (/\b(por|cada) semana\b/.test(p)) {
    const limite = somarDias(hoje, -55);
    const primeira = d.movs.reduce((min, m) => (m.data! < min ? m.data! : min), hoje);
    const inicio = primeira > limite ? primeira : limite;
    const semanas = Math.max(1, (diasEntre(inicio, hoje) + 1) / 7);
    return {
      texto: `Em média, você ${verbo} ${brl(Math.round(soma(filtrarPeriodo(movs, inicio, hoje)) / semanas))} por semana.`,
      periodo: `${formatarData(inicio)} a ${formatarData(hoje)}`,
      sugestoes: ["Qual minha média por mês?", "Em qual dia da semana gasto mais?"],
    };
  }
  if (/\b(por|cada) dia\b|\bdiari[oa]\b/.test(p)) {
    const fim = per.fim > hoje ? hoje : per.fim;
    const dias = diasEntre(per.inicio, fim) + 1;
    const total = soma(filtrarPeriodo(movs, per.inicio, fim));
    return {
      texto: `Em média, você ${verbo} ${brl(Math.round(total / dias))} por dia ${per.rotulo}.`,
      itens: [`${brl(total)} em ${dias} ${dias === 1 ? "dia" : "dias"}`],
      sugestoes: ["Quanto posso gastar por dia?", "Qual minha média por mês?"],
    };
  }

  // Por mês: só meses fechados e com algum lançamento (o atual está pela metade).
  const meses = Array.from({ length: mesesPedidos(p) ?? 6 }, (_, i) => deslocarMes(mesAtual, -(i + 1))).filter((m) =>
    d.movs.some((x) => x.data!.startsWith(m)),
  );
  const totalDe = (m: string) => soma(movs.filter((x) => x.data!.startsWith(m)));
  if (!meses.length)
    return {
      texto: `Ainda não há um mês completo para tirar a média. Até agora, este mês são ${brl(totalDe(mesAtual))}${alvo ? ` com ${alvo.nome}` : ""}.`,
    };
  const valores = meses.map((m) => ({ nome: maiuscula(rotuloDoMes(m, hoje)), valor: totalDe(m) }));
  const med = Math.round(valores.reduce((s, x) => s + x.valor, 0) / valores.length);
  return {
    texto: `Em média, você ${verbo} ${brl(med)} por mês (${meses.length === 1 ? `só ${rotuloDoMes(meses[0], hoje)} por enquanto` : `últimos ${meses.length} meses fechados`}).`,
    barras: [...valores.slice(0, 6).reverse(), { nome: `${nomeMes(mesAtual)} (até hoje)`, valor: totalDe(mesAtual) }],
    sugestoes: ["Em que posso cortar?", alvo ? "E comparado ao mês passado?" : "Gastei mais que no mês passado?"],
  };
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
