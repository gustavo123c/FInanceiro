// Assistente: o que ainda vai acontecer. Quanto dá para gastar, o que falta pagar e receber, contas fixas e cortes.
import { calcularResumo, filtrarPeriodo } from "./calculos";
import { deslocarMes, limitesDoMes, nomeMes } from "./periodo";
import { normalizar } from "./texto";
import { detetiveDeAssinaturas } from "./assinaturas";
import { quantia } from "./assistente-assunto";
import { brl, type Contexto, type DadosAssistente, type Resposta } from "./assistente-base";

/** Nos primeiros dias, antes de lançar o que recebeu, "já não sobra nada" seria um susto sem motivo. */
const semDinheiroNoMes = (d: DadosAssistente, mes: string) => !d.projecao?.aReceber && !d.movs.some((m) => m.tipo === "entrada" && m.data?.startsWith(mes));

/** Quanto posso gastar / posso gastar R$ 200? */
export function podeGastar({ p, pj, nomeAtual, d, mesAtual }: Contexto): Resposta | null {
  if (/(posso|da pra|da para|consigo|devo|daria pra|daria para) (gastar|comprar|pagar)|quanto (eu )?tenho (pra|para) gastar|limite (por )?dia/.test(p)) {
    if (!pj) return { texto: "Ainda não dá para calcular: preciso de alguns dias de lançamentos neste mês." };
    const dias = `${pj.diasRestantes} ${pj.diasRestantes === 1 ? "dia" : "dias"}`;
    const total = quantia(p);
    const parcelas = Math.max(1, Math.min(48, Number(p.match(/\b(\d{1,2}) ?(?:x|vezes|parcelas)\b/)?.[1] ?? 1)));
    const valor = total && Math.ceil(total / parcelas);
    if (semDinheiroNoMes(d, mesAtual))
      return {
        texto: `Ainda não entrou dinheiro em ${nomeAtual}, então não dá para dizer quanto sobra. Quando você lançar o que recebeu, eu faço a conta.`,
        itens: valor && parcelas > 1 ? [`Em ${parcelas} vezes, ficam ${brl(valor)} por mês`] : undefined,
        sugestoes: ["Quanto sobrou no mês passado?", "O que tenho para pagar?"],
      };
    if (valor) {
      const resta = pj.livre - valor;
      if (resta < 0)
        return {
          texto:
            pj.livre > 0
              ? `Melhor não este mês: ${parcelas > 1 ? `cada uma das ${parcelas} parcelas é de ${brl(valor)}, e ` : ""}sobram ${brl(pj.livre)} livres até o fim do mês${parcelas > 1 ? ". Faltariam" : ", e faltariam"} ${brl(-resta)}.`
              : "Melhor não este mês: já não sobra dinheiro livre depois das contas.",
          sugestoes: ["Em que posso cortar?", "Como vou fechar o mês?"],
        };
      return {
        texto:
          parcelas > 1
            ? `A primeira parcela cabe: são ${parcelas} de ${brl(valor)}. Depois dela, ainda sobram ${brl(resta)} para os ${dias} que faltam.`
            : `Dá, sim. Depois de gastar ${brl(valor)}, ainda sobram ${brl(resta)} para os ${dias} que faltam.`,
        itens: [
          ...(parcelas > 1 ? [`Nos próximos ${parcelas === 2 ? "mês" : `${parcelas - 1} meses`}, ${brl(valor)} já saem comprometidos`] : []),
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
export function fecharMes({ p, d, nomeAtual, mesAtual, pj, hoje }: Contexto): Resposta | null {
  if (/quant[ao]s? (dias )?faltam? .*(acabar|fim|final|terminar)/.test(p)) {
    const faltam = Number(limitesDoMes(hoje.slice(0, 7)).fim.slice(8)) - Number(hoje.slice(8));
    return {
      texto: faltam ? `${faltam === 1 ? "Falta 1 dia" : `Faltam ${faltam} dias`} para acabar ${nomeAtual}.` : "O mês acaba hoje.",
      sugestoes: ["Como vou fechar o mês?"],
    };
  }
  if (
    /dinheiro (vai )?acaba|(vou|vai) ficar (sem|no)|vou fechar|vai fechar|fechar o mes|previsao|vai sobrar|vou gastar|vou terminar|no vermelho|(fim|final) do mes/.test(
      p,
    )
  ) {
    if (!pj) return { texto: "Ainda não dá para prever: preciso de alguns dias de lançamentos neste mês." };
    const neg = pj.primeiroNegativo;
    const gastou = calcularResumo(filtrarPeriodo(d.movs, `${mesAtual}-01`, hoje), d.modo).saidas;
    const aindaSai = Math.max(0, pj.saldoHoje + pj.aReceber - pj.saldoFinal);
    if (/\bvou gastar\b/.test(p))
      return {
        texto: `No ritmo atual, ${nomeAtual} deve fechar com ${brl(gastou + aindaSai)} de gastos.`,
        itens: [`Já saíram ${brl(gastou)}`, `Ainda devem sair ${brl(aindaSai)}`],
        sugestoes: ["Como vou fechar o mês?", "Em que posso cortar?"],
      };
    if (semDinheiroNoMes(d, mesAtual))
      return {
        texto: `Ainda não entrou dinheiro em ${nomeAtual}. No seu gasto de costume, até o fim do mês devem sair ${brl(gastou + aindaSai)}.`,
        itens: pj.aPagar ? [`Contas a pagar: ${brl(pj.aPagar)}`] : undefined,
        sugestoes: ["Quanto sobrou no mês passado?", "O que tenho para pagar?"],
      };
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
export function ondeCortar({ p, d, hoje, mesAtual: corrente }: Contexto): Resposta | null {
  if (/\b(corta|cortar|economizar|reduzir|gastar menos|poupar)\b/.test(p)) {
    // Na primeira semana quase não há gastos: vale o mês que fechou.
    const passado = deslocarMes(corrente, -1);
    const usaPassado = Number(hoje.slice(8)) < 7 && d.movs.some((m) => m.tipo === "saida" && m.data?.startsWith(passado));
    const mesAtual = usaPassado ? passado : corrente;
    const quando = usaPassado ? `em ${nomeMes(passado).toLowerCase()}` : "este mês";
    const atual = calcularResumo(filtrarPeriodo(d.movs, `${mesAtual}-01`, usaPassado ? limitesDoMes(passado).fim : hoje), d.modo);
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
      ...subiram.slice(0, 3).map((c) => `${c.categoria}: ${brl(c.total)} ${quando}, contra ${brl(c.media)} de média`),
      ...atual.porCategoria
        .filter((c) => !subiram.some((s) => s.categoria === c.categoria))
        .slice(0, Math.max(0, 3 - subiram.length))
        .map((c) => `${c.categoria}: ${brl(c.total)} ${quando} (uma das maiores)`),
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
