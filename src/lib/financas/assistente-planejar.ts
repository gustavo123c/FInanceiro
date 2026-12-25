// Assistente: o que ainda vai acontecer. Quanto dá para gastar, o que falta pagar e receber, contas fixas e cortes.
import { calcularResumo, filtrarPeriodo } from "./calculos";
import { deslocarMes, limitesDoMes } from "./periodo";
import { normalizar } from "./texto";
import { detetiveDeAssinaturas, type RecorrenciaSimples } from "./assinaturas";
import { agruparPorPessoa } from "./cobranca";
import { ocorrenciasNoPeriodo, type RecorrenciaBase } from "./projecao";
import { assunto, quantia } from "./assistente-assunto";
import { brl, diaMes, type Contexto, type Resposta } from "./assistente-base";

/** Quanto posso gastar / posso gastar R$ 200? */
export function podeGastar({ p, pj }: Contexto): Resposta | null {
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
  return null;
}

/** Como o mês vai fechar */
export function fecharMes({ p, nomeAtual, pj }: Contexto): Resposta | null {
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
  return null;
}

/** Quem me deve */
export function quemMeDeve({ p, d }: Contexto): Resposta | null {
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
  return null;
}

/** O que tenho para pagar */
export function contasAPagar({ p, d, hoje, mesAtual }: Contexto): Resposta | null {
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
  return null;
}

/** Assinaturas (menos "quanto gastei com assinaturas em tal mês", que é a categoria) */
export function assinaturas({ p, d, hoje, alvoGasto }: Contexto): Resposta | null {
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
  return null;
}

/** Onde cortar */
export function ondeCortar({ p, d, hoje, mesAtual }: Contexto): Resposta | null {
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
  return null;
}
