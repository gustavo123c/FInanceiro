// Assistente: o que está em aberto. O que vence, o que falta pagar, quem ainda não pagou e quanto há guardado.
import { lerVencimento } from "./a-vencer";
import type { RecorrenciaSimples } from "./assinaturas";
import { assunto } from "./assistente-assunto";
import { brl, diaMes, lista, maisNovos, porCento, soma, type Contexto, type DadosAssistente, type Resposta } from "./assistente-base";
import { agruparPorPessoa } from "./cobranca";
import { diaDaSemana, prazo, somarDias } from "./datas";
import { MESES, deslocarMes, limitesDoMes, nomeMes } from "./periodo";
import { ocorrenciasNoPeriodo, type RecorrenciaBase } from "./projecao";
import { normalizar } from "./texto";

interface Linha {
  nome: string;
  pessoa: string | null;
  valor: number;
  /** null: sem dia certo ("na espera") */
  data: string | null;
}

/** De que dias a pergunta fala, olhando para a frente. `ateOFim` é o padrão: até o fim do mês, com o que já venceu junto. */
function adiante(p: string, hoje: string): { de: string; ate: string; rotulo: string; ateOFim: boolean } {
  const mes = hoje.slice(0, 7);
  const entre = (de: string, ate: string, rotulo: string) => ({ de, ate, rotulo, ateOFim: false });
  const domingo = somarDias(hoje, (7 - diaDaSemana(hoje)) % 7);
  if (/\bhoje\b/.test(p)) return entre(hoje, hoje, "hoje");
  if (/semana que vem|proxima semana/.test(p)) return entre(somarDias(domingo, 1), somarDias(domingo, 7), "na semana que vem");
  if (/\bsemana\b/.test(p)) return entre(hoje, domingo, `até domingo (${diaMes(domingo)})`);
  const dias = p.match(/(?:proximos|em|daqui a) (\d{1,3}) dias/);
  if (dias) return entre(hoje, somarDias(hoje, Number(dias[1])), `nos próximos ${dias[1]} dias`);
  const mesInteiro = (m: string) => {
    const l = limitesDoMes(m);
    return entre(l.inicio, l.fim, `em ${nomeMes(m).toLowerCase()}`);
  };
  if (/mes que vem|proximo mes/.test(p) && !/\bdia \d/.test(p)) return mesInteiro(deslocarMes(mes, 1));
  const citado = MESES.findIndex((m) => new RegExp(`\\b${normalizar(m)}\\b`).test(p)) + 1;
  if (citado && !/\bdia \d/.test(p) && citado !== Number(mes.slice(5))) return mesInteiro(deslocarMes(mes, (citado - Number(mes.slice(5)) + 12) % 12));
  const dia = lerVencimento(`conta ${p.replace(/\bvencem\b/g, "vence").replace(/(?<!vence )\b(?:no )?dia (?=\d)/g, "vence dia ")}`, hoje)?.data;
  if (dia && dia >= hoje) return entre(dia, dia, dia === somarDias(hoje, 1) ? "amanhã" : `no dia ${diaMes(dia)}`);
  return { de: hoje, ate: limitesDoMes(mes).fim, rotulo: "até o fim do mês", ateOFim: true };
}

/** Contas em aberto, o que está na espera e as contas fixas que ainda vão cair até `ate`. */
function linhasDe(d: DadosAssistente, lado: "pagar" | "receber", ate: string): Linha[] {
  const entrada = lado === "receber";
  const abertas = (entrada ? d.aReceber : d.aPagar) ?? [];
  const ids = new Set(abertas.map((c) => c.id));
  const fixas = d.recorrencias.filter((x): x is RecorrenciaSimples & RecorrenciaBase => !!x.proximaData);
  return [
    ...abertas.map((c) => ({ nome: c.descricao, pessoa: c.pessoa ?? null, valor: c.valorCentavos, data: c.vencimento })),
    ...d.espera
      .filter((m) => (entrada ? m.tipo === "entrada" : m.tipo === "saida") && !ids.has(m.id))
      .map((m) => ({ nome: m.descricao, pessoa: m.pessoa ?? null, valor: m.valorCentavos, data: null })),
    ...ocorrenciasNoPeriodo(fixas, d.hoje, ate)
      .filter((e) => (e.tipo === "entrada") === entrada)
      .map((e) => ({ nome: e.descricao, pessoa: null, valor: e.valorCentavos, data: e.data })),
  ].sort((a, b) => (a.data ?? "9").localeCompare(b.data ?? "9"));
}

const COMUNS = new Set(
  (
    "quando quanto quanta quais qual que quem vence vencem vencer venceu vencendo vencida vencidas vencido vencidos vencimento conta contas boleto boletos proxima proximo proximas " +
    "proximos pagar pago pagou receber recebo tenho falta preciso ainda este esse essa esta nesta nessa mes semana dia dias ano hoje amanha para pra por com dos das meu minha meus " +
    "minhas vou vai cai entra paguei recebi ganhei quero sei foi ja eu me atrasada atrasadas atrasado atrasados aberto abertas devo devendo nao tem alguma algum total tudo todas nos nas fim ate vem depois"
  ).split(" "),
);
/** "quando vence a luz": as contas de que a pergunta fala. null: ela não cita nenhuma palavra além das comuns. */
function citadas(p: string, linhas: Linha[]): { termo: string; achadas: Linha[] } | null {
  const palavras = p.split(" ").filter((t) => t.length > 2 && !COMUNS.has(t) && !/^valor\d|^\d/.test(t) && !MESES.some((m) => normalizar(m) === t));
  if (!palavras.length) return null;
  const nomes = (l: Linha) => normalizar(`${l.nome} ${l.pessoa ?? ""}`).split(/[^a-z0-9]+/);
  return { termo: palavras.join(" "), achadas: linhas.filter((l) => palavras.some((t) => nomes(l).includes(t))) };
}

const nomeDe = (l: Linha) => (l.pessoa && normalizar(l.pessoa) !== normalizar(l.nome) ? `${l.nome} (${l.pessoa})` : l.nome);

function mostrar(linhas: Linha[], hoje: string): string[] {
  return [
    ...linhas.slice(0, 8).map((l) => `${nomeDe(l)}: ${brl(l.valor)}${l.data ? ` (${l.data < hoje ? "venceu" : "dia"} ${diaMes(l.data)})` : ""}`),
    ...(linhas.length > 8 ? [`e mais ${linhas.length - 8}`] : []),
  ];
}

const total = (l: Linha[]) => l.reduce((s, x) => s + x.valor, 0);
const LINKS = {
  pagar: { href: "/transacoes?fila=abertos", rotulo: "Ver contas em aberto" },
  receber: { href: "/vencimentos?tipo=receber", rotulo: "Ver o que falta receber" },
};

/** "Quando vence a luz?", "quando cai o salário?", "qual a próxima conta?" */
function quando(p: string, d: DadosAssistente, lado: "pagar" | "receber"): Resposta | null {
  const proxima = /proxim[oa] (conta|boleto|vencimento|pagamento)\b/.test(p);
  if (!proxima && !/\b(quando|que dia)\b/.test(p)) return null;
  const verbo = lado === "pagar" ? "vence" : "cai";
  const linhas = linhasDe(d, lado, somarDias(d.hoje, 370)).filter((l) => l.data);
  const pedidas = proxima ? null : citadas(p, linhas);
  if (pedidas && !pedidas.achadas.length) {
    // Sem conta cadastrada, a última vez dá uma ideia do dia.
    const alvo = assunto(p, d.movs);
    const antes = alvo && maisNovos(d.movs.filter((m) => alvo.filtro(m) && (m.tipo === "entrada") === (lado === "receber")))[0];
    return {
      texto: antes
        ? `Não há data marcada para ${alvo.nome}. O último foi em ${diaMes(antes.data!)}: ${brl(antes.valorCentavos)}.`
        : `Não achei “${pedidas.termo}” entre as contas em aberto nem nas contas fixas.`,
      sugestoes: [lado === "pagar" ? "O que tenho para pagar?" : "Quem me deve?"],
    };
  }
  const l = (pedidas?.achadas ?? linhas).find((x) => !proxima || x.data! >= d.hoje);
  if (!l) return { texto: lado === "pagar" ? "Nenhuma conta com vencimento marcado." : "Nenhum valor a receber com dia marcado." };
  const passou = l.data! < d.hoje;
  return {
    texto: `${nomeDe(l)} ${passou ? (lado === "pagar" ? "venceu" : "era para") : verbo} ${passou ? "em " : ""}${passou ? diaMes(l.data!) : `${prazo(l.data!, d.hoje)}${l.data! > somarDias(d.hoje, 1) ? `, no dia ${diaMes(l.data!)}` : ""}`}: ${brl(l.valor)}.`,
    sugestoes: [lado === "pagar" ? "O que vence esta semana?" : "Quanto vou receber este mês?"],
  };
}

function noPeriodo(p: string, d: DadosAssistente, lado: "pagar" | "receber"): Resposta {
  const { hoje } = d;
  const per = adiante(p, hoje);
  const todas = linhasDe(d, lado, per.ate);
  const venceu = (l: Linha) => !!l.data && l.data < hoje;
  const atrasadas = todas.filter(venceu);
  const sugestoes = lado === "pagar" ? ["Quanto posso gastar por dia?", "Como vou fechar o mês?"] : ["O que tenho para pagar?", "Quem me deve?"];
  const dizer = (n: number) =>
    lado === "pagar" ? (n === 1 ? "Uma conta já venceu" : `${n} contas já venceram`) : n === 1 ? "Um já venceu" : `${n} já venceram`;

  if (/atrasad|vencid|venceu|venceram/.test(p)) {
    if (!atrasadas.length) return { texto: lado === "pagar" ? "Nenhuma conta atrasada." : "Ninguém está atrasado com você.", sugestoes };
    return {
      texto: lado === "pagar" ? `${dizer(atrasadas.length)}, somando ${brl(total(atrasadas))}.` : `Estão atrasados ${brl(total(atrasadas))}.`,
      itens: mostrar(atrasadas, hoje),
      link: LINKS[lado],
      sugestoes,
    };
  }
  let linhas = todas.filter((l) => (per.ateOFim ? !l.data || l.data <= per.ate : !!l.data && l.data >= per.de && l.data <= per.ate));
  const pedidas = citadas(p, linhas);
  if (pedidas?.achadas.length) linhas = pedidas.achadas;
  if (!linhas.length)
    return {
      texto:
        per.ateOFim && lado === "pagar"
          ? "Nada a pagar por enquanto: não há contas em aberto nem contas fixas até o fim do mês."
          : `Nada a ${lado} ${per.rotulo}.${atrasadas.length ? ` ${dizer(atrasadas.length)}, somando ${brl(total(atrasadas))}.` : ""}`,
      link: atrasadas.length ? LINKS[lado] : undefined,
      sugestoes: lado === "pagar" ? ["Quanto posso gastar por dia?"] : ["Quem me deve?"],
    };
  const fora = per.ateOFim ? linhas.filter(venceu) : atrasadas;
  return {
    texto:
      `Você tem ${brl(total(linhas))} para ${lado} ${per.rotulo}.` +
      (fora.length ? (per.ateOFim ? ` ${dizer(fora.length)}.` : ` Fora isso, ${dizer(fora.length).toLowerCase()} (${brl(total(fora))}).`) : ""),
    itens: mostrar(linhas, hoje),
    link: ((lado === "pagar" ? d.aPagar : d.aReceber) ?? []).length ? LINKS[lado] : undefined,
    sugestoes,
  };
}

/** Quem me deve e o que ainda vai entrar */
export function quemMeDeve({ p, d }: Contexto): Resposta | null {
  const deve = /(me deve|me devem|quem deve|me devendo|quem .*(nao|falta) .*pag|quem .*atrasad|\bquando .*(me pag|vai pagar))/.test(p);
  if (!deve && !/a receber|\b(vou|falta|tenho que|tenho para|tenho pra) receber|\bquando (cai|entra|recebo|vou receber|eu recebo)\b/.test(p)) return null;
  const q = quando(p, d, "receber");
  if (q) return q;
  // Com um dia ou "atrasado" na pergunta, vale o vencimento; sem isso, tudo o que devem.
  if (/atrasad|vencid|\bvou receber\b/.test(p) || !adiante(p, d.hoje).ateOFim) return noPeriodo(p, d, "receber");
  const comData = (d.aReceber ?? []).filter((c) => c.vencimento);
  const abertas = [
    ...(d.aReceber ?? []).map((c) => ({ ...c, tipo: "entrada" })),
    ...d.espera.filter((m) => m.tipo === "entrada" && !d.aReceber?.some((c) => c.id === m.id)),
  ];
  const g = agruparPorPessoa(abertas);
  if (!g.length) return { texto: "Ninguém está te devendo agora (nada a receber em aberto)." };
  const pedido = citadas(
    p,
    abertas.map((c) => ({ nome: c.descricao, pessoa: c.pessoa ?? null, valor: c.valorCentavos, data: null })),
  )?.achadas[0];
  const um = pedido && g.find((x) => normalizar(x.nome) === normalizar(pedido.pessoa ?? pedido.nome));
  const link = comData.length ? LINKS.receber : { href: "/transacoes?fila=espera", rotulo: "Abrir Na espera" };
  if (um) return { texto: `${um.nome} te deve ${brl(um.total)} (${um.itens.length} ${um.itens.length === 1 ? "lançamento" : "lançamentos"}).`, link };
  return {
    texto: `Te devem ${brl(g.reduce((s, x) => s + x.total, 0))} no total.`,
    barras: g.slice(0, 6).map((x) => ({ nome: x.nome, valor: x.total })),
    link,
  };
}

/** O que tenho para pagar */
export function contasAPagar({ p, d }: Contexto): Resposta | null {
  if (
    !/\b(devo|devendo)\b|a pagar|(tenho|falta|preciso|vou) (que |pra |para |de )?pagar|\bvence(m|r|u|ram|ndo)?\b|vencid[oa]s?|vencimento|atrasad[oa]s?|proxim[oa]s? (contas?|boletos?|pagamentos?)|(contas|boletos) (em )?abert[oa]s?|^(minhas )?(contas|boletos) (de|do|da|para|pra|desta|dessa|deste|desse) (?!agua|luz|gas|internet|telefone|celular)/.test(
      p,
    )
  )
    return null;
  return quando(p, d, "pagar") ?? noPeriodo(p, d, "pagar");
}

/** "Quanto tenho na poupança?", "quanto tenho guardado?" */
export function quantoGuardado({ p, d }: Contexto): Resposta | null {
  if (!d.contas || !/(quanto|saldo).*\b(guardad[oa]|na|no|nas|da|do|das|em)\b/.test(p) || !/\btenho\b|\btem\b|\bsaldo\b/.test(p)) return null;
  const nome = (c: { nome: string }) => normalizar(c.nome);
  const guardadas = d.contas.filter((c) => c.tipo === "investimento");
  const todas = /\b(nas|das|todas as) contas\b|\bno banco\b/.test(p);
  const citada = d.contas.filter((c) => ` ${p} `.includes(` ${nome(c)} `)).sort((a, b) => b.nome.length - a.nome.length)[0];
  const porPalavra = d.contas.filter((c) =>
    nome(c)
      .split(" ")
      .some((t) => t.length > 3 && p.split(" ").includes(t) && t !== "conta"),
  );
  const pedidas = citada
    ? [citada]
    : todas
      ? d.contas.filter((c) => c.tipo !== "cartao")
      : /guardad|poupanca|reserva|investid/.test(p) && !porPalavra.length
        ? guardadas
        : porPalavra;
  if (!pedidas.length)
    return /guardad|poupanca|reserva/.test(p)
      ? {
          texto: "Não há uma conta de poupança ou investimento cadastrada. Crie uma em Contas para eu acompanhar.",
          link: { href: "/contas", rotulo: "Abrir Contas" },
        }
      : null;
  const semInicio = pedidas.filter((c) => !c.saldoConhecido);
  return {
    texto:
      pedidas.length === 1
        ? `${pedidas[0].nome} está com ${brl(pedidas[0].saldo)}.`
        : `Você tem ${brl(pedidas.reduce((s, c) => s + c.saldo, 0))} em ${pedidas.length} contas.`,
    itens: [
      ...(pedidas.length > 1 ? pedidas.map((c) => `${c.nome}: ${brl(c.saldo)}`) : []),
      ...(semInicio.length ? [`Conta só o que foi lançado: falta dizer o saldo inicial de ${lista(semInicio.map((c) => c.nome))}`] : []),
    ],
    link: { href: "/contas", rotulo: "Ver contas" },
  };
}

/** "Estou dentro da meta?", "meta de alimentação" */
export function comoVaoAsMetas({ p, d }: Contexto): Resposta | null {
  if (!d.metas || !/\bmetas?\b|\blimites?\b(?! (por )?dia)/.test(p)) return null;
  if (!d.metas.length) return { texto: "Você ainda não criou nenhuma meta. Dá para criar em Ajustes.", link: { href: "/ajustes", rotulo: "Abrir Ajustes" } };
  const pedidas = d.metas.filter((m) =>
    normalizar(m.nome)
      .split(" ")
      .some((t) => t.length > 3 && p.split(" ").includes(t)),
  );
  const metas = pedidas.length ? pedidas : d.metas;
  const dizer = (m: (typeof metas)[number]) => {
    const falta = m.valorCentavos - m.atual;
    return m.tipo === "limite_categoria"
      ? `${m.nome}: ${brl(m.atual)} de ${brl(m.valorCentavos)} (${porCento(m.atual, m.valorCentavos)}%), ${falta >= 0 ? `ainda cabem ${brl(falta)}` : `passou ${brl(-falta)}`}`
      : `${m.nome}: ${brl(m.atual)} de ${brl(m.valorCentavos)}, ${falta > 0 ? `faltam ${brl(falta)}` : "meta alcançada"}`;
  };
  if (metas.length === 1) return { texto: `${dizer(metas[0])}.` };
  const passou = metas.filter((m) => m.tipo === "limite_categoria" && m.atual > m.valorCentavos);
  return {
    texto: passou.length ? `Você passou do limite em ${lista(passou.map((m) => m.nome))}.` : "Por enquanto, nenhum limite foi passado este mês.",
    itens: metas.map(dizer),
  };
}

/** "Já paguei a luz?", "quanto recebi da Loja Sol?": se a conta está em aberto, diz isso. */
export function aindaAberta(p: string, d: DadosAssistente, lado: "pagar" | "receber"): string | null {
  const l = citadas(p, linhasDe(d, lado, somarDias(d.hoje, 31)))?.achadas[0];
  if (!l) return null;
  const quando = !l.data
    ? "sem dia certo"
    : l.data < d.hoje
      ? `venceu em ${diaMes(l.data)}`
      : lado === "pagar"
        ? `vence ${prazo(l.data, d.hoje)}`
        : `previsto para ${diaMes(l.data)}`;
  return `${nomeDe(l)} ainda está em aberto: ${brl(l.valor)}, ${quando}.`;
}

/** O que já devia ter sido pago ou recebido e ficou fora da resposta. */
export function foraDaConta({ d, per }: Contexto, tipos: ("entrada" | "saida")[]): string[] {
  const l = (d.naoPagos ?? []).filter((m) => m.data! >= per.inicio && m.data! <= per.fim);
  return tipos.flatMap((tipo) => {
    const v = soma(l.filter((m) => m.tipo === tipo));
    return v ? [`Fora ${brl(v)} ${tipo === "saida" ? "de contas ainda não pagas" : "que ainda não entraram"}`] : [];
  });
}
