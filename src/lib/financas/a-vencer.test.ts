import { describe, expect, it } from "vitest";
import { lerEntreContas } from "./entre-contas";
import { dizerQuando, lerFrase, montarFrase } from "./frase";
import { lerVarias } from "./varias";

const HOJE = "2026-12-25"; // sexta-feira
const ler = (t: string) => lerFrase(t, "saida", HOJE)!;

describe("conta que ainda vai ser paga", () => {
  it.each([
    ["luz 180 vence dia 28", "Luz", "2026-12-28"],
    ["luz vence dia 5 180", "Luz", "2027-01-05"],
    ["aluguel 1500 dia 5 do mês que vem", "Aluguel", "2027-01-05"],
    ["aluguel 1500 dia 5 de janeiro", "Aluguel", "2027-01-05"],
    ["internet 99,90 até segunda", "Internet", "2026-12-28"],
    ["pagar internet 99 sexta", "Internet", "2026-12-25"],
    ["tenho que pagar o contador 350 dia 30", "Contador", "2026-12-30"],
    ["pagar luz 180", "Luz", "2026-12-25"],
    ["gás 110 amanhã", "Gás", "2026-12-26"],
    ["dentista 250 próxima terça", "Dentista", "2026-12-29"],
    ["dentista 250 sexta que vem", "Dentista", "2027-01-01"],
    ["boleto do curso 300 vence 10/01", "Curso", "2027-01-10"],
    ["cartório 88 daqui a 3 dias", "Cartório", "2026-12-28"],
    ["água 90 venceu dia 20", "Água", "2026-12-20"],
    ["iptu 800 vence dia 31 do mes que vem", "Iptu", "2027-01-31"],
  ])("%s", (texto, descricao, dia) => {
    expect(ler(texto)).toMatchObject({ tipo: "saida", descricao, data: dia, vencimento: dia });
  });

  it.each([
    ["uber até o aeroporto 30", "2026-12-25"],
    ["gasolina 100 dia 20", "2026-12-20"],
    ["almoço 30 sábado passado", "2026-12-19"],
    ["almoço 30 sexta passada", "2026-12-18"],
    ["almoço 30 sexta", "2026-12-25"],
    ["segunda almoço 30", "2026-12-21"],
    ["bolo pra amanhã 50", "2026-12-25"],
    ["mercado 90 hoje", "2026-12-25"],
    ["bar 50 25/06", "2026-06-25"],
  ])("já foi pago: %s", (texto, dia) => {
    expect(ler(texto)).toMatchObject({ data: dia, vencimento: null });
  });

  it("o que vão pagar", () => {
    expect(ler("Ana vai me pagar 50 dia 5")).toMatchObject({ tipo: "entrada", pessoa: "Ana", valorCentavos: 5000, vencimento: "2027-01-05" });
    expect(ler("receber 1200 da Loja Sol dia 30")).toMatchObject({ tipo: "entrada", pessoa: "Loja Sol", vencimento: "2026-12-30" });
    expect(ler("Caio me deve 50")).toMatchObject({ data: null, vencimento: null });
    expect(ler("Caio me deve 50 até sexta que vem")).toMatchObject({ tipo: "entrada", pessoa: "Caio", data: "2027-01-01", vencimento: "2027-01-01" });
  });

  it("um dia dito uma vez vale para todas", () => {
    const l = lerVarias("luz 180 e água 90 vence dia 28", "saida", HOJE)!;
    expect(l.map((x) => [x.descricao, x.vencimento])).toEqual([
      ["Luz", "2026-12-28"],
      ["Água", "2026-12-28"],
    ]);
  });

  it("a tela diz que ainda não saiu", () => {
    const e = { hoje: HOJE, categoria: "Moradia", conta: "Nubank", destino: null, forma: null, parcelas: null, pessoa: "", aberta: true };
    const texto = (tipo: "saida" | "entrada") =>
      montarFrase({ ...e, tipo, data: "2026-12-28" })
        .map((p) => p.texto + (p.depois ?? ""))
        .join(" ");
    expect(texto("saida")).toBe("Em Moradia, vence em 28/12, sai de Nubank, como vai pagar?, com alguém?");
    expect(texto("entrada")).toBe("A receber até 28/12, em Nubank, de quem?, como vai receber?, Moradia");
    expect(dizerQuando(ler("gás 110 amanhã"), HOJE)).toBe("vence amanhã");
  });
});

describe("o dinheiro só mudou de lugar", () => {
  const contas = [
    { id: "c", nome: "Nubank", tipo: "corrente" },
    { id: "p", nome: "Poupança Caixa", tipo: "investimento" },
    { id: "d", nome: "Carteira", tipo: "carteira" },
  ];
  const entre = (t: string) => lerEntreContas(t, contas, "c");
  it.each([
    ["transferi 200 para poupança", "c", "p"],
    ["guardei 100 na poupança", "c", "p"],
    ["passei 50 pra carteira", "c", "d"],
    ["tirei 100 da poupança", "p", "c"],
    ["saquei 80", "c", "d"],
    ["transferi 30 para o Nubank", "p", "c"],
  ])("%s", (t, de, para) => {
    const r = entre(t);
    if (t.includes("Nubank"))
      expect(r).toBeNull(); // a conta de sempre: não dá para saber de onde veio
    else expect(r).toEqual({ de, para });
  });
  it("mandar para uma pessoa continua gasto", () => {
    expect(entre("transferi 200 para Ana")).toBeNull();
    expect(entre("mandei 50 pro Caio")).toBeNull();
    expect(entre("tirei 20 do mercado")).toBeNull();
  });
  it("sem a conta no site: guardar é investir, e tirar de lá não é gasto", () => {
    expect(ler("transferi 200 para poupança")).toMatchObject({ tipo: "investimento", descricao: "Poupança", pessoa: null });
    expect(ler("tirei 100 da poupança")).toMatchObject({ tipo: "entrada", descricao: "Resgate da poupança" });
  });
});

it("trabalho avulso é entrada, a não ser que a pessoa diga que pagou", () => {
  expect(ler("freela 1200 da Loja Sol")).toMatchObject({ tipo: "entrada", descricao: "Freela", pessoa: "Loja Sol" });
  expect(ler("paguei o freela 300")).toMatchObject({ tipo: "saida", descricao: "Freela" });
});

it("o valor pode vir antes do nome", () => {
  const nomes = (t: string) => lerVarias(t, "saida", HOJE)?.map((l) => [l.descricao, l.valorCentavos / 100]) ?? null;
  expect(nomes("50 mercado e 20 uber")).toEqual([
    ["Mercado", 50],
    ["Uber", 20],
  ]);
  expect(nomes("50 de mercado, 20,50 de uber")).toEqual([
    ["Mercado", 50],
    ["Uber", 20.5],
  ]);
  expect(nomes("2 pizzas e 1 refri")).toBeNull();
  expect(nomes("2 cafés e 3 pães 14")).toBeNull();
});

it.each([
  ["cinquenta conto de gasolina", "Gasolina", 5000],
  ["50 pila de pão", "Pão", 5000],
  ["das mei 76", "DAS-MEI", 7600],
  ["vendi um bolo 80", "Venda de bolo", 8000],
])("%s", (t, descricao, valor) => expect(ler(t)).toMatchObject({ descricao, valorCentavos: valor }));
