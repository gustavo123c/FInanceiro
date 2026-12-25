import { describe, expect, it } from "vitest";
import type { Movimento } from "./tipos";
import { periodoDaPergunta, responderLocal, type DadosAssistente } from "./assistente";
import { limpar, quantia } from "./assistente-assunto";

const HOJE = "2026-12-12";
let n = 0;
const mv = (data: string | null, tipo: string, descricao: string, valor: number, extra: Partial<Movimento> = {}): Movimento =>
  ({ id: String(n++), data, tipo, descricao, valorCentavos: valor, ...extra }) as Movimento;

const movs = [
  mv("2026-12-01", "entrada", "Salário", 300000),
  mv("2026-12-03", "saida", "Uber", 2500, { categoria: "Transporte" }),
  mv("2026-12-05", "saida", "Uber Eats", 4000, { categoria: "Alimentação" }),
  mv("2026-12-08", "saida", "Mercado", 20000, { categoria: "Alimentação" }),
  mv("2026-11-10", "saida", "Uber", 3000, { categoria: "Transporte" }),
  mv("2026-11-15", "saida", "Mercado", 10000, { categoria: "Alimentação" }),
];
const d: DadosAssistente = {
  movs,
  espera: [mv(null, "entrada", "Caio", 6500, { pessoa: "Caio" })],
  recorrencias: [],
  projecao: null,
  hoje: HOJE,
  modo: "por_compra",
};

describe("assistente", () => {
  it("entende o período", () => {
    expect(periodoDaPergunta("quanto gastei mes passado", HOJE)).toMatchObject({ inicio: "2026-11-01", fim: "2026-11-30" });
    expect(periodoDaPergunta("gastos em novembro", HOJE).inicio).toBe("2026-11-01");
    expect(periodoDaPergunta("gastos em dezembro", HOJE).inicio).toBe("2026-12-01");
    expect(periodoDaPergunta("ultimos 3 meses", HOJE)).toMatchObject({ inicio: "2026-10-01", fim: HOJE });
  });
  it("quanto gastei com uber (palavra da descrição)", () => {
    expect(responderLocal("Quanto gastei com Uber este mês?", d)?.texto).toBe("Você gastou R$ 65,00 com Uber este mês, em 2 vezes.");
  });
  it("por categoria, nos últimos meses", () => {
    expect(responderLocal("quanto gastei com alimentação nos últimos 2 meses", d)?.texto).toContain("R$ 340,00");
  });
  it("quem me deve", () => {
    expect(responderLocal("quanto o Caio me deve?", d)?.texto).toBe("Caio te deve R$ 65,00 (1 lançamento).");
  });
  it("sobrou", () => {
    expect(responderLocal("quanto sobrou?", d)?.texto).toBe("Sobraram R$ 2.735,00 este mês.");
  });
  it("maior gasto", () => {
    expect(responderLocal("qual meu maior gasto?", d)?.texto).toContain("Mercado: R$ 200,00");
  });
  it("não entende → null (vai para a IA)", () => {
    expect(responderLocal("me conta uma piada", d)).toBeNull();
  });
});

describe("assistente: dias, continuações e nomes", () => {
  it("últimos N dias e semanas", () => {
    expect(periodoDaPergunta("quanto gastei nos ultimos 5 dias", HOJE)).toMatchObject({ inicio: "2026-12-08", fim: HOJE, rotulo: "nos últimos 5 dias" });
    expect(periodoDaPergunta("gastos dos ultimos cinco dias", HOJE).inicio).toBe("2026-12-08");
    expect(periodoDaPergunta("ultimas 2 semanas", HOJE).inicio).toBe("2026-11-29");
    expect(periodoDaPergunta("semana passada", HOJE)).toMatchObject({ inicio: "2026-11-29", fim: "2026-12-05" });
  });
  it("mostra o nome com acento", () => {
    expect(responderLocal("quanto gastei em alimentacao", d)?.texto).toBe("Você gastou R$ 240,00 com Alimentação este mês, em 2 vezes.");
    expect(responderLocal("quanto gastei com uber", d)?.texto).toContain("com Uber este mês");
  });
  it("entende continuação com novo período", () => {
    const r1 = responderLocal("quanto eu gastei em alimentação nos ultimos 5 dias", d)!;
    expect(r1.texto).toBe("Você gastou R$ 200,00 com Alimentação nos últimos 5 dias, em 1 vez.");
    const r2 = responderLocal("mas quantos nos ultimos 10 dias?", d, r1.entendida)!;
    expect(r2.texto).toBe("Você gastou R$ 240,00 com Alimentação nos últimos 10 dias, em 2 vezes.");
    const r3 = responderLocal("e no mês passado?", d, r2.entendida)!;
    expect(r3.texto).toBe("Você gastou R$ 100,00 com Alimentação em novembro, em 1 vez.");
  });
  it("entende continuação com novo assunto", () => {
    const r1 = responderLocal("quanto gastei com mercado mês passado", d)!;
    const r2 = responderLocal("e com uber?", d, r1.entendida)!;
    expect(r2.texto).toBe("Você gastou R$ 30,00 com Uber em novembro, em 1 vez.");
  });
  it("sem pergunta anterior, continuação não é respondida", () => {
    expect(responderLocal("e nos ultimos 5 dias?", d)).toBeNull();
  });
});

describe("assistente: períodos novos", () => {
  const per = (t: string) => periodoDaPergunta(limpar(t), HOJE); // 12/12/2026 é sábado
  it.each([
    ["dia 5", "2026-12-05", "2026-12-05"],
    ["no dia 20", "2026-11-20", "2026-11-20"],
    ["dia 3 de novembro", "2026-11-03", "2026-11-03"],
    ["dia 05/11", "2026-11-05", "2026-11-05"],
    ["de 1 a 10", "2026-12-01", "2026-12-10"],
    ["do dia 5 ao dia 8 de novembro", "2026-11-05", "2026-11-08"],
    ["desde outubro", "2026-10-01", HOJE],
    ["em novembro de 2025", "2025-11-01", "2025-11-30"],
    ["ano passado", "2025-01-01", "2025-12-31"],
    ["em 2025", "2025-01-01", "2025-12-31"],
    ["anteontem", "2026-12-10", "2026-12-10"],
    ["no fim de semana", "2026-12-12", "2026-12-13"],
    ["fim de semana passado", "2026-12-05", "2026-12-06"],
    ["na segunda", "2026-12-07", "2026-12-07"],
    ["mês retrasado", "2026-10-01", "2026-10-31"],
    ["este mês até hoje", "2026-12-01", "2026-12-31"],
  ])("%s", (t, inicio, fim) => {
    expect(per(t)).toMatchObject({ inicio, fim });
  });
});

describe("assistente: valores e assunto", () => {
  it("lê valores em reais", () => {
    expect(quantia(limpar("posso gastar R$ 1.500,50?"))).toBe(150050);
    expect(quantia(limpar("posso comprar algo de 200 reais"))).toBe(20000);
    expect(quantia(limpar("posso gastar 200?"))).toBe(20000);
    expect(quantia(limpar("2 mil reais"))).toBe(200000);
    expect(quantia(limpar("quanto posso gastar nos 5 dias"))).toBeNull();
    expect(quantia(limpar("gastos de 1 a 10"))).toBeNull();
  });
  it("limpar duas vezes dá no mesmo (a pergunta anterior volta já limpa)", () => {
    const t = limpar("Gastos acima de R$ 50,00 em Alimentação?");
    expect(limpar(t)).toBe(t);
  });
  it("erro de digitação e sinônimo", () => {
    expect(responderLocal("quanto gastei com ubre", d)?.texto).toContain("com Uber este mês");
    expect(responderLocal("quanto gastei com comida", d)?.texto).toContain("com Alimentação");
    expect(responderLocal("quanto gastei com mercdo", d)?.texto).toContain("com Mercado");
  });
  it("não inventa assunto", () => {
    expect(responderLocal("quanto gastei com viagem", d)?.texto).toContain('Não encontrei lançamentos com "viagem"');
    expect(responderLocal("quanto gastei no total este mês?", d)?.texto).toBe("Você gastou R$ 265,00 este mês.");
  });
  it("só o assunto", () => {
    expect(responderLocal("uber", d)?.texto).toContain("R$ 65,00 com Uber");
    expect(responderLocal("mercado mês passado", d)?.texto).toContain("R$ 100,00 com Mercado em novembro");
    expect(responderLocal("salário", d)?.texto).toContain("Você recebeu R$ 3.000,00");
  });
});

describe("assistente: perguntas novas", () => {
  const pj = { saldoHoje: 100000, livre: 100000, porDia: 5000, diasRestantes: 20, aPagar: 0, aReceber: 0, saldoFinal: 80000, primeiroNegativo: null, dias: [] };
  const dp: DadosAssistente = { ...d, projecao: pj };
  const t = (q: string, ant?: string) => responderLocal(q, dp, ant);

  it("simula um gasto", () => {
    expect(t("posso gastar 200?")?.texto).toBe("Dá, sim. Depois de gastar R$ 200,00, ainda sobram R$ 800,00 para os 20 dias que faltam.");
    expect(t("dá pra comprar algo de R$ 1.500,00?")?.texto).toContain("faltariam R$ 500,00");
    expect(t("Quanto posso gastar por dia?")?.texto).toContain("R$ 50,00 por dia");
  });
  it("compara os mesmos dias do mês passado", () => {
    const r = t("gastei mais que no mês passado?")!;
    expect(r.barras).toEqual([
      { nome: "Dezembro até dia 12", valor: 26500 },
      { nome: "Novembro até dia 12", valor: 3000 },
    ]);
    expect(r.texto).toContain("R$ 235,00 a mais");
  });
  it("compara dois meses fechados e um assunto", () => {
    const comOutubro = { ...dp, movs: [...movs, mv("2026-10-04", "saida", "Farmácia", 5000, { categoria: "Saúde" })] };
    const r = responderLocal("compare outubro com novembro", comOutubro)!;
    expect(r.barras).toEqual([
      { nome: "Novembro", valor: 13000 },
      { nome: "Outubro", valor: 5000 },
    ]);
    expect(t("compare Uber com o mês passado")?.texto).toBe("Você gastou R$ 35,00 a mais com Uber (117%): R$ 65,00 contra R$ 30,00.");
  });
  it("média por mês e por dia", () => {
    expect(t("qual minha média de gastos por mês?")?.texto).toBe("Em média, você gasta R$ 130,00 por mês (só novembro por enquanto).");
    expect(t("quanto gasto em média por dia?")?.texto).toContain("por dia este mês");
  });
  it("onde gasto mais, dia e mês mais caros", () => {
    const r = t("onde eu gasto mais?")!;
    expect(r.texto).toContain("Alimentação: R$ 240,00, 91%");
    expect(r.barras?.[0]).toMatchObject({ nome: "Alimentação", valor: 24000 });
    expect(t("em que dia gastei mais?")?.texto).toContain("no dia 08/12, terça-feira: R$ 200,00");
    expect(t("qual mês gastei mais?")?.texto).toContain("em dezembro: R$ 265,00");
    expect(t("em qual dia da semana gasto mais?")?.texto).toContain("às terças");
  });
  it("lista, com filtro de valor", () => {
    expect(t("mostre meus gastos com uber")?.lancamentos?.map((l) => l.descricao)).toEqual(["Uber Eats", "Uber"]);
    expect(t("quais gastos acima de 100 reais?")?.lancamentos?.map((l) => l.descricao)).toEqual(["Mercado"]);
    expect(t("meus últimos gastos")?.lancamentos).toHaveLength(5);
    expect(t("o que comprei dia 5?")?.lancamentos?.map((l) => l.descricao)).toEqual(["Uber Eats"]);
  });
  it("última vez, quantas vezes e porcentagem", () => {
    expect(t("quando foi a última vez que gastei com mercado?")?.texto).toContain("em 08/12, há 4 dias: R$ 200,00");
    expect(t("quantas vezes andei de uber?")?.texto).toContain("Uber: 2 vezes este mês");
    expect(t("quantos % gastei com alimentação?")?.texto).toContain("Alimentação foi 91%");
    expect(t("quanto por cento da renda gastei?")?.texto).toBe("Você gastou 9% do que entrou este mês.");
  });
  it("resumo, previsão e contas a pagar", () => {
    expect(t("como estou este mês?")?.texto).toContain("entraram R$ 3.000,00 e saíram R$ 265,00");
    expect(t("como vou fechar o mês?")?.texto).toContain("sobra de R$ 800,00");
    expect(t("gasto mais do que ganho?")?.texto).toContain("Sobraram");
    expect(t("o que tenho para pagar?")?.texto).toContain("Nada a pagar");
    const com = responderLocal("quanto devo?", { ...dp, aPagar: [{ id: "x", descricao: "Luz", valorCentavos: 12000, vencimento: "2026-12-10" }] });
    expect(com?.texto).toBe("Você tem R$ 120,00 para pagar até o fim do mês. Uma conta já venceu.");
    expect(com?.itens).toEqual(["Luz: R$ 120,00 (venceu 10/12)"]);
  });
  it("continua a conversa com média, lista e comparação", () => {
    const r = t("quanto gastei com uber?")!;
    expect(t("E a média por mês?", r.entendida)?.texto).toBe("Em média, você gasta com Uber R$ 30,00 por mês (só novembro por enquanto).");
    expect(t("E comparado ao mês passado?", r.entendida)?.texto).toContain("com Uber (117%)");
    expect(t("e quais foram os lançamentos?", r.entendida)?.lancamentos).toHaveLength(2);
    expect(t("E no mês passado?", r.entendida)?.texto).toContain("R$ 30,00 com Uber em novembro");
    expect(t("quem me deve?", r.entendida)?.texto).toContain("R$ 65,00");
  });
  it("não repete a resposta anterior quando a pergunta é outra coisa", () => {
    const ant = t("quanto gastei com uber?")!.entendida;
    expect(t("me conta uma piada", ant)).toBeNull();
    expect(t("e com viagem?", ant)?.texto).toBe('Não encontrei lançamentos com "viagem".');
    expect(t("e no total?", ant)?.texto).toBe("Você gastou R$ 265,00 este mês.");
    expect(t("quanto gastei com ubr?")?.texto).toContain("com Uber");
  });
  it("não compara com um período sem lançamentos", () => {
    expect(t("compare novembro com outubro")?.texto).toContain("Ainda não dá para comparar");
  });
  it("toda sugestão oferecida tem resposta", () => {
    const perguntas = [
      "oi",
      "quanto gastei?",
      "quanto gastei com uber?",
      "quanto recebi?",
      "quanto sobrou?",
      "como estou?",
      "onde gasto mais?",
      "maior gasto",
      "em que posso cortar?",
      "gastei mais que mês passado?",
      "compare uber com mês passado",
      "média por mês",
      "média por semana",
      "posso gastar 200?",
      "como vou fechar o mês?",
      "o que tenho para pagar?",
      "quanto gastei com uber em outubro",
    ];
    for (const q of perguntas) {
      const r = t(q);
      expect(r, q).not.toBeNull();
      for (const s of r!.sugestoes ?? []) expect(t(s, r!.entendida)?.texto, `${q} → ${s}`).not.toMatch(/Não encontrei lançamentos com|^undefined/);
    }
  });
});

describe("assistente: perguntas do jeito que se fala", () => {
  const dados: DadosAssistente = { ...d, movs: [...movs, mv("2025-12-10", "saida", "Mercado", 15000, { categoria: "Alimentação" })] };
  const texto = (p: string, anterior?: string) => responderLocal(p, dados, anterior)?.texto;
  it.each([
    ["quanto gastei sem contar o mercado", "Sem contar Mercado: você gastou R$ 65,00 este mês."],
    ["quanto gastei tirando transporte e mercado", "Sem contar Transporte e Mercado: você gastou R$ 40,00 este mês."],
    ["quanto gastei sem contar o mercado mês passado", "Sem contar Mercado: você gastou R$ 30,00 em novembro."],
    ["quanto gastei com transporte e alimentação", "Você gastou R$ 265,00 com Transporte e Alimentação este mês, em 3 vezes."],
    ["gastei mais com transporte ou mercado", "Foi com Mercado: R$ 200,00 este mês, contra R$ 25,00 com Transporte."],
    ["gastei menos com transporte ou mercado", "Foi com Transporte: R$ 25,00 este mês, contra R$ 200,00 com Mercado."],
    ["quanto gastei em dezembro do ano passado", "Você gastou R$ 150,00 em dezembro de 2025."],
    ["já paguei o mercado?", "Sim, Mercado foi pago em 08/12: R$ 200,00."],
    ["qual foi o menor gasto", "Seu menor gasto este mês foi Uber: R$ 25,00 (dia 03/12)."],
    ["teve algum gasto maior que 100?", "Gastos a partir de R$ 100,00 este mês: 1, somando R$ 200,00."],
    ["quanto gastei sem contar moradia", 'Não encontrei gastos com "moradia" para deixar de fora. Tente o nome da categoria.'],
    ["quanto gastei sem contar uber no mês passado", "Sem contar Uber: você gastou R$ 100,00 em novembro."],
    ["quanto tenho", "Sobraram R$ 2.735,00 este mês."],
  ])("%s", (pergunta, resposta) => {
    expect(texto(pergunta)).toBe(resposta);
  });
  it('compara meses citados com "ou" e responde se está gastando muito', () => {
    expect(texto("gastei mais em novembro ou dezembro")).toMatch(/^Foi em dezembro/);
    expect(texto("estou gastando muito?")).toMatch(/^Você gastou .* a mais/);
  });
  it("conta que não foi paga: diz quando foi a última", () => {
    const so = { ...d, movs: movs.filter((m) => !(m.descricao === "Mercado" && m.data!.startsWith("2026-12"))) };
    expect(responderLocal("já paguei o mercado?", so)?.texto).toBe("Não achei pagamento de Mercado este mês. O último foi em 15/11/2026: R$ 100,00.");
  });
});

describe("assistente: contas em aberto, saldos e metas", () => {
  const aberta = (id: string, descricao: string, valorCentavos: number, vencimento: string, pessoa: string | null = null) => ({
    id,
    descricao,
    valorCentavos,
    vencimento,
    pessoa,
  });
  const fixa = (descricao: string, tipo: string, valorCentavos: number, proximaData: string) =>
    ({ descricao, tipo, valorCentavos, frequencia: "mensal", proximaData, ativa: true }) as never;
  const dados: DadosAssistente = {
    ...d,
    hoje: "2026-12-12", // sábado
    aPagar: [
      aberta("l", "Luz", 18000, "2026-12-15"),
      aberta("c", "Contador", 35000, "2026-12-10", "Marta"),
      aberta("a", "Aluguel", 120000, "2027-01-05"),
      aberta("g", "Gás", 11000, "2026-12-13"),
    ],
    aReceber: [aberta("s", "Site", 120000, "2026-12-20", "Loja Sol"), aberta("b", "Bolo", 8000, "2026-12-09", "Bia")],
    recorrencias: [fixa("Salário", "entrada", 300000, "2027-01-01"), fixa("Internet", "saida", 9900, "2026-12-18")],
    naoPagos: [mv("2026-12-10", "saida", "Contador", 35000)],
    contas: [
      { nome: "Nubank", tipo: "corrente", saldo: 123456, saldoConhecido: true },
      { nome: "Poupança", tipo: "investimento", saldo: 500000, saldoConhecido: true },
    ],
    metas: [
      { nome: "Alimentação", tipo: "limite_categoria", valorCentavos: 80000, atual: 25200 },
      { nome: "Lazer", tipo: "limite_categoria", valorCentavos: 5000, atual: 6000 },
    ],
  };
  const r = (p: string) => responderLocal(p, dados);
  it.each([
    ["quais contas vencem amanhã?", "Você tem R$ 110,00 para pagar amanhã. Fora isso, uma conta já venceu (R$ 350,00)."],
    ["o que vence semana que vem", "Você tem R$ 279,00 para pagar na semana que vem. Fora isso, uma conta já venceu (R$ 350,00)."],
    ["quanto vou pagar em janeiro", "Você tem R$ 1.299,00 para pagar em janeiro. Fora isso, uma conta já venceu (R$ 350,00)."],
    ["contas de janeiro", "Você tem R$ 1.299,00 para pagar em janeiro. Fora isso, uma conta já venceu (R$ 350,00)."],
    ["tem conta atrasada?", "Uma conta já venceu, somando R$ 350,00."],
    ["quando vence a luz?", "Luz vence em 3 dias, no dia 15/12: R$ 180,00."],
    ["qual a próxima conta?", "Gás vence amanhã: R$ 110,00."],
    ["quando cai o salário?", "Salário cai em 20 dias, no dia 01/01: R$ 3.000,00."],
    ["quando vence o condomínio?", "Não achei “condominio” entre as contas em aberto nem nas contas fixas."],
    ["já paguei a luz?", "Ainda não. Luz ainda está em aberto: R$ 180,00, vence em 3 dias."],
    ["quanto recebi da Loja Sol?", "Nada este mês. Site (Loja Sol) ainda está em aberto: R$ 1.200,00, previsto para 20/12."],
    ["quanto tenho a receber da Loja Sol?", "Loja Sol te deve R$ 1.200,00 (1 lançamento)."],
    ["quem está atrasado comigo?", "Estão atrasados R$ 80,00."],
    ["quanto tenho na poupança?", "Poupança está com R$ 5.000,00."],
    ["quanto tenho nas contas?", "Você tem R$ 6.234,56 em 2 contas."],
    ["meta de alimentação", "Alimentação: R$ 252,00 de R$ 800,00 (32%), ainda cabem R$ 548,00."],
    ["estou dentro da meta?", "Você passou do limite em Lazer."],
    ["quanto gastei no cartão?", "Não encontrei gastos com cartão este mês."],
    ["apaga o último lançamento", "Aqui eu só respondo perguntas, não mudo nada. Para isso, toque no lançamento na lista."],
    ["quanto falta pra acabar o mês?", "Faltam 19 dias para acabar dezembro."],
  ])("%s", (pergunta, resposta) => expect(r(pergunta)?.texto).toBe(resposta));

  it("a soma do mês avisa o que ficou de fora", () => {
    expect(r("quanto gastei este mês?")?.itens).toEqual(["Fora R$ 350,00 de contas ainda não pagas"]);
  });
  it("acha a categoria que a pessoa renomeou", () => {
    const casa = { ...dados, movs: [mv("2026-12-02", "saida", "Reforma", 90000, { categoria: "Casa" })] };
    expect(responderLocal("quanto gastei com moradia?", casa)?.texto).toBe("Você gastou R$ 900,00 com Casa este mês, em 1 vez.");
  });
  it("quem vai me pagar e quando", () => {
    expect(r("quando a Loja Sol vai me pagar?")?.texto).toContain("Site (Loja Sol)");
  });
});
