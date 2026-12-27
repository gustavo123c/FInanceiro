// Assistente: o que já aconteceu. Quanto, quando, quantas vezes e com quê.
import { calcularResumo, contaComoSaida, filtrarPeriodo, maioresGastos, topEstabelecimentos } from "./calculos";
import { variacaoPercentual } from "./dinheiro";
import { formatarData } from "./datas";
import { deslocarMes, nomeMes } from "./periodo";
import { assunto, quantia, termoPedido } from "./assistente-assunto";
import { aindaAberta, foraDaConta } from "./assistente-contas";
import { temPeriodo } from "./assistente-periodo";
import {
  brl,
  maiuscula,
  vezes,
  soma,
  diaMes,
  porCento,
  diasEntre,
  linkLancamentos,
  citar,
  maisNovos,
  mesmosDias,
  type Contexto,
  type Resposta,
} from "./assistente-base";

/** "Já paguei o aluguel?" pede sim ou não. */
export function jaPaguei({ p, d, hoje, per, datas, saidasDe, alvoGasto }: Contexto): Resposta | null {
  if (/^(eu )?(ja )?paguei\b|^ja (foi|esta) pag/.test(p) && !/quanto/.test(p)) {
    const alvo = alvoGasto();
    const aberta = aindaAberta(p, d, "pagar");
    const pagoNoPeriodo = alvo && saidasDe(d.movs).some((m) => alvo.filtro(m) && m.data! >= per.inicio && m.data! <= per.fim);
    if (aberta && !pagoNoPeriodo) return { texto: `Ainda não. ${aberta}`, sugestoes: ["O que tenho para pagar?"] };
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
  return null;
}

/** "Quanto custa o aluguel?", "quanto pago de internet?" */
export function quantoCusta({ p, saidasDe, d, alvoGasto }: Contexto): Resposta | null {
  if (!/^quanto (e|eh|esta|ta|custa|custou|(eu )?pago)\b/.test(p) || /\bpor (mes|dia|semana)\b|\bmedia\b/.test(p)) return null;
  const alvo = alvoGasto();
  const feitos = alvo && maisNovos(saidasDe(d.movs).filter(alvo.filtro));
  if (!feitos?.length) return null;
  return {
    texto: `O último pagamento de ${alvo!.nome} foi de ${brl(feitos[0].valorCentavos)}, em ${formatarData(feitos[0].data!)}.`,
    itens:
      feitos.length > 1 && feitos[1].valorCentavos !== feitos[0].valorCentavos
        ? [`Antes disso: ${brl(feitos[1].valorCentavos)}, em ${formatarData(feitos[1].data!)}`]
        : undefined,
    sugestoes: ["O que tenho para pagar?"],
  };
}

/** Última vez */
export function ultimaVez({ p, d, hoje }: Contexto): Resposta | null {
  if (/ultima vez|ultimo (gasto|pagamento|lancamento)|ultima compra|\bquando (foi|eu|comprei|paguei|gastei|recebi)/.test(p)) {
    // "a última vez que cortei o cabelo", "quando comprei o tênis": o assunto vem depois do verbo.
    const doVerbo = p.match(/(?:ultima vez que|\bquando) (?:eu )?(?!foi\b)\w+ (?:(?:o|a|os|as|um|uma|no|na|com|de|em|meu|minha) )*(\w{3}.*)$/)?.[1];
    const alvo = assunto(p, d.movs) ?? (doVerbo ? assunto(`com ${doVerbo}`, d.movs) : null);
    const pedido = alvo ? null : (termoPedido(p) ?? doVerbo);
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
  return null;
}

/** Quantas vezes */
export function quantasVezes({ p, d, per, datas, doPer, alvoGasto }: Contexto): Resposta | null {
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
  return null;
}

/** Maior gasto */
export function maiorGasto({ p, d, per, datas, doPer, alvoGasto }: Contexto): Resposta | null {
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
  return null;
}

/** Menor gasto */
export function menorGasto({ p, per, datas, doPer, saidasDe, alvoGasto }: Contexto): Resposta | null {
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
  return null;
}

/** Onde gasto mais */
export function ondeGastoMais({ p, d, per, datas, doPer, r, barrasDe, ganhoContraGasto }: Contexto): Resposta | null {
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
  return null;
}

/** Lista de lançamentos */
export function listar({ p, d, per, datas, doPer }: Contexto): Resposta | null {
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
  return null;
}

/** Quanto investi */
export function investi({ p, per, datas, r }: Contexto): Resposta | null {
  if (/\b(investi|investido|investimentos?|aportei|aportes?)\b/.test(p))
    return { texto: r.investido ? `Você investiu ${brl(r.investido)} ${per.rotulo}.` : `Nenhum investimento lançado ${per.rotulo}.`, periodo: datas };
  return null;
}

/** Como estou */
export function comoEstou(c: Contexto): Resposta | null {
  const { p, d, hoje, mesAtual, per, datas, r, barrasDe, pj } = c;
  if (
    /\bentrou e (quanto )?saiu\b|\b(resumo|balanco|situacao|visao geral)\b|\bcomo (eu )?(que )?(estou|to|ta|esta|estao|vai|vao|foi|foram|anda|andam|ficou)\b/.test(
      p,
    )
  ) {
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
        ...foraDaConta(c, ["saida", "entrada"]),
      ],
      periodo: datas,
      sugestoes: ["Gastei mais que no mês passado?", "Em que posso cortar?", "Como vou fechar o mês?"],
    };
  }
  return null;
}

/** Quanto recebi / entrou */
export function recebi(c: Contexto): Resposta | null {
  const { p, per, datas, doPer, r, ganhoContraGasto } = c;
  if (!ganhoContraGasto && /(recebi|entrou|entraram|ganhei|minhas entradas|quanto entra)/.test(p)) {
    const entradas = doPer.filter((m) => m.tipo === "entrada");
    const alvo = assunto(p, entradas);
    const aberta = alvo ? null : aindaAberta(p, c.d, "receber");
    if (aberta) return { texto: `Nada ${per.rotulo}. ${aberta}`, sugestoes: ["Quem me deve?"] };
    if (alvo)
      return {
        texto: `Você recebeu ${brl(soma(entradas.filter(alvo.filtro)))} de ${alvo.nome} ${per.rotulo}.`,
        link: linkLancamentos(per, alvo),
        periodo: datas,
      };
    const maiores = [...entradas].sort((a, b) => b.valorCentavos - a.valorCentavos).slice(0, 4);
    return {
      texto: `Entraram ${brl(r.entradas)} ${per.rotulo}.`,
      itens: foraDaConta(c, ["entrada"]),
      lancamentos: maiores.length > 1 ? citar(maiores) : undefined,
      periodo: datas,
      sugestoes: ["Quanto sobrou?", "E no mês passado?", "Quem me deve?"],
    };
  }
  return null;
}

/** Sobrou / saldo */
export function sobrou(c: Contexto): Resposta | null {
  const { p, per, datas, r, ganhoContraGasto } = c;
  if (ganhoContraGasto || /(sobrou|sobraram|saldo|economizei|guardei|fechei)|^quanto (eu )?(ainda )?tenho$/.test(p)) {
    if (!r.entradas && !r.saidas && !r.investido)
      return {
        texto: `Ainda não há lançamentos ${per.rotulo}.`,
        itens: foraDaConta(c, ["saida", "entrada"]),
        periodo: datas,
        sugestoes: ["E no mês passado?"],
      };
    return {
      texto: r.saldo >= 0 ? `Sobraram ${brl(r.saldo)} ${per.rotulo}.` : `${maiuscula(per.rotulo)} saiu ${brl(-r.saldo)} a mais do que entrou.`,
      itens: [
        `Entradas: ${brl(r.entradas)}`,
        `Gastos: ${brl(r.saidas)}`,
        ...(r.investido ? [`Investido: ${brl(r.investido)}`] : []),
        ...foraDaConta(c, ["saida", "entrada"]),
      ],
      periodo: datas,
      sugestoes: ["E no mês passado?", "Como vou fechar o mês?"],
    };
  }
  return null;
}

/** Quanto gastei (com X) */
export function quantoGastei(c: Contexto): Resposta | null {
  const { p, per, datas, doPer, r, saidasDe, alvoGasto, barrasDe } = c;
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
      itens: foraDaConta(c, ["saida"]),
      link: linkLancamentos(per, null),
      periodo: datas,
      sugestoes: ["Gastei mais que no mês passado?", "Qual meu maior gasto?", "Em que posso cortar?"],
    };
  }
  return null;
}
