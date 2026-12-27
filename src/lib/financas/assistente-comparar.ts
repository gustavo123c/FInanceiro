// Assistente: comparações, porcentagens e médias.
import { calcularResumo, contaComoSaida, filtrarPeriodo } from "./calculos";
import { variacaoPercentual } from "./dinheiro";
import { diaDaSemana, formatarData, somarDias } from "./datas";
import { deslocarMes, limitesDoMes, nomeMes } from "./periodo";
import { assunto, assuntosJuntos, quantia, type Assunto } from "./assistente-assunto";
import { mesesCitados, mesesPedidos, rotuloDoMes, temPeriodo, type Periodo } from "./assistente-periodo";
import {
  brl,
  maiuscula,
  vezes,
  soma,
  diaMes,
  porCento,
  diasEntre,
  lista,
  mesmosDias,
  type Contexto,
  type DadosAssistente,
  type Resposta,
} from "./assistente-base";

const DIAS_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NOS_DIAS = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

/** Quanto por cento */
export function porcentagem({ p, per, datas, doPer, r, saidasDe, alvoGasto }: Contexto): Resposta | null {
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
  return null;
}

/** "Gastei mais em novembro ou dezembro?" */
export function entreMeses({ p, d, hoje, per, alvoGasto }: Contexto): Resposta | null {
  if (/\b(mais|menos)\b/.test(p) && /\bou\b/.test(p) && new Set(mesesCitados(p, hoje)).size === 2) {
    const c = comparar(p, d, per, alvoGasto());
    const [a, b] = c.barras ?? [];
    if (!a || a.valor === b.valor) return c;
    const maior = a.valor > b.valor === /\bmais\b/.test(p) ? a : b;
    return { ...c, texto: `Foi em ${maior.nome.toLowerCase()}. ${c.texto}` };
  }
  return null;
}

/** Dois ou mais assuntos: "uber ou ifood" compara, "lazer e transporte" soma. */
export function variosAssuntos({ p, d, per, datas, doPer, saidasDe }: Contexto): Resposta | null {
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
  return null;
}

/** Comparar períodos */
export function compararPeriodos({ p, d, per, alvoGasto, ganhoContraGasto }: Contexto): Resposta | null {
  if (
    !ganhoContraGasto &&
    quantia(p) === null &&
    /compar|\ba mais\b.*\bque\b|(?<!onde .*|que .*)gast(ando|ei) (muito|demais|pouco|bem)\b|(mais|menos) (do )?que\b|diferenca|em relacao|\baument|\bdiminu|\bsubi(u|ram)\b|\bcai(u|ram)\b|\bversus\b|\bvs\b/.test(
      p,
    )
  )
    return comparar(p, d, per, alvoGasto());
  return null;
}

/** Dia, dia da semana ou mês em que mais gastou */
export function diaQueMais({ p, d, per, alvoGasto }: Contexto): Resposta | null {
  const queDia = p.match(/\b(?:que|qual|quais)\s+(?:foi\s+)?(?:o\s+|os\s+)?(dias? da semana|dia|mes)\b/);
  if (queDia && /\bmais\b|maior/.test(p)) return diaQueMaisGastou(p, d, per, queDia[1], alvoGasto());
  return null;
}

/** Médias */
export function medias({ p, d, per }: Contexto): Resposta | null {
  if (/\bmedia\b|em media|costumo|\b(por|cada) (mes|dia|semana)\b|mensalmente/.test(p)) return media(p, d, per);
  return null;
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
  // No começo do mês, os mesmos dias do mês passado dizem pouco: mostra quanto ele deu inteiro.
  const mesDe = (l: Lado) => l.inicio.slice(0, 7);
  if (mesDe(a) === mesAtual && b.inicio.endsWith("-01") && (!vb || !de(b).length)) {
    const antes = inteiro(mesDe(b));
    const deu = total(antes, calcularResumo(de(antes), d.modo));
    const mesB = rotuloDoMes(mesDe(b), hoje);
    if (deu)
      return {
        texto: `${va ? `Ainda é cedo para comparar: você gastou ${brl(va)}${com} este mês` : `Este mês ainda não tem gastos${com}`}. Em ${mesB}, o mês inteiro deu ${brl(deu)}.`,
        barras: [
          { nome: "Este mês", valor: va },
          { nome: antes.nome, valor: deu },
        ],
        sugestoes: ["Em que posso cortar?", "Como vou fechar o mês?"],
      };
  }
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
    // Na primeira semana do mês, a média do mês diz pouco: vale a dos últimos 30 dias.
    const cedo = per.rotulo === "este mês" && diasEntre(per.inicio, fim) < 6;
    const primeira = d.movs.reduce((min, m) => (m.data! < min ? m.data! : min), hoje);
    const recuo = somarDias(hoje, -29);
    const inicio = cedo ? (primeira > recuo ? primeira : recuo) : per.inicio;
    const dias = diasEntre(inicio, fim) + 1;
    const total = soma(filtrarPeriodo(movs, inicio, fim));
    return {
      texto: `Em média, você ${verbo} ${brl(Math.round(total / dias))} por dia ${cedo ? `nos últimos ${dias} dias` : per.rotulo}.`,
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
