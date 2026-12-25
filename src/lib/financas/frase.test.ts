import { describe, expect, it } from "vitest";
import { dizerData, intencaoDaBusca, lerFrase, lerFraseFalada, montarFrase, type EstadoFrase } from "./frase";

const HOJE = "2026-12-25";
const base: EstadoFrase = {
  tipo: "saida",
  data: HOJE,
  hoje: HOJE,
  categoria: "Transporte",
  conta: "Conta corrente",
  destino: null,
  forma: "pix",
  parcelas: 1,
  pessoa: "",
};
const escrita = (e: Partial<EstadoFrase>) =>
  montarFrase({ ...base, ...e })
    .map((p) => p.texto + (p.depois ?? ""))
    .join(" ");

describe("montarFrase", () => {
  it("um gasto se lê como uma frase", () => {
    expect(escrita({})).toBe("Em Transporte, hoje, saiu de Conta corrente, no Pix, à vista, com alguém?");
    expect(escrita({ parcelas: 3, pessoa: "Caio", data: "2026-12-24" })).toBe("Em Transporte, ontem, saiu de Conta corrente, no Pix, em 3×, com Caio");
  });

  it("o que falta vira pergunta e fica marcado", () => {
    const vazias = montarFrase({ ...base, categoria: null, forma: null }).filter((p) => p.vazia);
    expect(vazias.map((p) => p.palavra)).toEqual(["categoria", "forma", "pessoa"]);
  });

  it("cada tipo tem a sua frase", () => {
    expect(escrita({ tipo: "transferencia", destino: "Reserva" })).toBe("De Conta corrente para Reserva, hoje");
    expect(escrita({ tipo: "investimento", forma: null })).toBe("Investido hoje, saiu de Conta corrente, como pagou?");
    expect(escrita({ tipo: "entrada", pessoa: "Loja", categoria: null })).toBe("Entrou hoje, em Conta corrente, de Loja, no Pix, qual categoria?");
  });

  it("parcelas só aparecem quando podem ser escolhidas", () => {
    expect(montarFrase({ ...base, parcelas: null }).some((p) => p.palavra === "parcelas")).toBe(false);
  });

  it("datas em palavras", () => {
    expect(dizerData(null, HOJE)).toBe("sem data certa");
    expect(dizerData("2026-12-26", HOJE)).toBe("amanhã");
    expect(dizerData("2026-12-03", HOJE)).toBe("em 03/12");
    expect(dizerData("2025-12-03", HOJE)).toBe("em 03/12/2025");
  });
});

describe("lerFrase", () => {
  it("sem valor, o texto é só a descrição", () => {
    expect(lerFrase("uber ontem", "saida", HOJE)).toBeNull();
    expect(lerFrase("", "saida", HOJE)).toBeNull();
  });

  it("lê valor, data e categoria", () => {
    expect(lerFrase("uber 24,50 ontem", "saida", HOJE)).toMatchObject({
      valorCentavos: 2450,
      data: "2026-12-24",
      descricao: "Uber",
      categoria: "Transporte",
      parcelas: 1,
    });
  });

  it("lê as parcelas sem confundir com o valor", () => {
    expect(lerFrase("geladeira 3000 em 10x", "saida", HOJE)).toMatchObject({ valorCentavos: 300000, parcelas: 10, descricao: "Geladeira" });
    expect(lerFrase("tênis 6 vezes 420", "saida", HOJE)).toMatchObject({ valorCentavos: 42000, parcelas: 6 });
    // "de 300" é o valor de cada parcela.
    expect(lerFrase("tv 10x de 300", "saida", HOJE)).toMatchObject({ valorCentavos: 300000, parcelas: 10, descricao: "Tv" });
    expect(lerFrase("geladeira em 10x de R$ 250", "saida", HOJE)).toMatchObject({ valorCentavos: 250000, parcelas: 10 });
  });

  it("respeita a aba escolhida, e o verbo pode trocar", () => {
    expect(lerFrase("cliente novo 500", "entrada", HOJE)).toMatchObject({ tipo: "entrada", categoria: null });
    expect(lerFrase("recebi 65 do caio", "saida", HOJE)).toMatchObject({ tipo: "entrada", pessoa: "Caio" });
    expect(lerFrase("500", "entrada", HOJE)).toMatchObject({ tipo: "entrada", descricao: "" });
  });
});

describe("busca que também lança e pergunta", () => {
  const de = (t: string) => {
    const r = intencaoDaBusca(t, HOJE);
    return r && ("pergunta" in r ? "pergunta" : r.lancar.valorCentavos);
  };
  it("um gasto com valor pode ser lançado", () => {
    expect(["uber 24,50 ontem", "geladeira 3000 em 10x", "recebi 65 do caio"].map(de)).toEqual([2450, 300000, 6500]);
  });
  it("pergunta é pergunta, mesmo com um valor no meio", () => {
    expect(["quanto gastei com uber", "posso gastar 200", "E quanto sobrou?", "Em que posso cortar", "qual meu maior gasto"].map(de)).toEqual(
      Array(5).fill("pergunta"),
    );
  });
  it("nome solto e número solto continuam sendo busca", () => {
    expect(["uber", "24,50", "quantum", "comodato", "", "a 5"].map(de)).toEqual(Array(6).fill(null));
  });
});

describe("como se fala", () => {
  const ler = (t: string) => {
    const r = lerFraseFalada(t, "saida", HOJE);
    return r && [r.valorCentavos, r.descricao, r.tipo];
  };
  it.each([
    ["padaria 12 reais e 90 centavos", 1290, "Padaria"],
    ["uber 24 e 50", 2450, "Uber"],
    ["Uber vinte e quatro e cinquenta", 2450, "Uber"],
    ["uber vinte e quatro reais e cinquenta centavos", 2450, "Uber"],
    ["mercado 1.200 reais e 5 centavos", 120005, "Mercado"],
    ["bala 50 centavos", 50, "Bala"],
    ["gastei 30 reais no mercado.", 3000, "Mercado"],
    ["geladeira três mil em dez vezes", 300000, "Geladeira"],
    ["mercado oitenta no pix ontem", 8000, "Mercado"],
  ])("%s", (frase, valor, nome) => {
    expect(ler(frase)).toEqual([valor, nome, "saida"]);
  });
  it("ditado sem valor continua sem valor", () => {
    expect(["uma pizza", "dois cafés no centro", "almoço"].map(ler)).toEqual([null, null, null]);
  });
  it("datas e parcelas continuam como eram", () => {
    expect(lerFrase("luz 24/12 e agua 50", "saida", HOJE)).toMatchObject({ valorCentavos: 5000, data: "2026-12-24" });
    expect(lerFrase("mercado dia 24 50", "saida", HOJE)).toMatchObject({ valorCentavos: 5000, data: "2026-12-24" });
  });
  it("dívida fica na espera, com a pessoa e o lado certo", () => {
    expect(lerFrase("Caio me deve 50", "saida", HOJE)).toMatchObject({ tipo: "entrada", valorCentavos: 5000, data: null, pessoa: "Caio" });
    expect(lerFrase("devo 80 pra Ana", "entrada", HOJE)).toMatchObject({ tipo: "saida", valorCentavos: 8000, data: null, pessoa: "Ana" });
  });
  it("na escrita, número por extenso sem reais é nome", () => {
    expect(lerFrase("Dois Irmãos", "saida", HOJE)).toBeNull();
    expect(lerFrase("uma pizza", "saida", HOJE)).toBeNull();
    expect(lerFrase("pizza quarenta reais", "saida", HOJE)).toMatchObject({ valorCentavos: 4000, descricao: "Pizza" });
  });
});
