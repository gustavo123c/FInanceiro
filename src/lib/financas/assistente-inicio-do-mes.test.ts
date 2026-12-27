import { describe, expect, it } from "vitest";
import type { Movimento } from "./tipos";
import { responderLocal, type DadosAssistente } from "./assistente";
import { projecaoDoMesAtual } from "./projecao";

const mv = (data: string, tipo: string, descricao: string, valorCentavos: number, categoria: string | null = null) =>
  ({ id: `${data}${descricao}`, data, tipo, descricao, valorCentavos, categoria, status: "pago" }) as unknown as Movimento;

const dezembro = [
  mv("2026-12-05", "entrada", "Salário", 150000),
  ...Array.from({ length: 28 }, (_, i) => mv(`2026-12-${String(i + 4).padStart(2, "0")}`, "saida", "Ônibus", 1000, "Transporte")),
  mv("2026-12-22", "saida", "Barbeiro", 3500, "Lazer"),
  mv("2026-12-23", "saida", "Spotify", 2000, "Lazer"),
  mv("2026-12-25", "saida", "Mercado", 9500, "Alimentação"),
];
const dados = (movs: Movimento[], hoje: string): DadosAssistente => ({
  movs,
  espera: [],
  recorrencias: [],
  projecao: projecaoDoMesAtual(movs, [], hoje, "por_compra").projecao,
  hoje,
  modo: "por_compra",
});
const primeiro = dados(dezembro, "2027-01-01");
const r = (p: string, d = primeiro) => responderLocal(p, d);

describe("perguntas no começo do mês", () => {
  it.each([
    ["quanto sobrou?", "Ainda não há lançamentos este mês."],
    ["gastei mais que no mês passado?", "Este mês ainda não tem gastos. Em dezembro de 2026, o mês inteiro deu R$ 430,00."],
    ["posso gastar 200?", "Ainda não entrou dinheiro em janeiro, então não dá para dizer quanto sobra. Quando você lançar o que recebeu, eu faço a conta."],
    ["quanto gastei no natal?", "Você gastou R$ 105,00 no dia 25 de dezembro de 2026."],
    ["quanto gastei na véspera de natal?", "Você gastou R$ 10,00 no dia 24 de dezembro de 2026."],
    ["quanto gastei no réveillon?", "Você gastou R$ 10,00 no dia 31 de dezembro de 2026."],
    ["quando foi a última vez que cortei o cabelo?", "A última vez com Barbeiro foi em 22/12, há 10 dias: R$ 35,00."],
  ])("%s", (pergunta, resposta) => expect(r(pergunta)?.texto).toBe(resposta));

  it("não assusta com o vermelho antes de lançar o que recebeu", () => {
    expect(r("estou no vermelho?")?.texto).toMatch(/^Ainda não entrou dinheiro em janeiro\./);
    expect(r("quanto vou gastar esse mês?")?.texto).toMatch(/^No ritmo atual, janeiro deve fechar com R\$/);
  });
  it("a média por dia olha os últimos 30 dias, e os cortes olham o mês que fechou", () => {
    expect(r("quanto gasto por dia?")?.texto).toMatch(/nos últimos \d+ dias\.$/);
    expect(r("em que posso cortar?")?.itens?.[0]).toContain("em dezembro");
  });
  it("um serviço que não existe não vira outro parecido", () => {
    expect(r("quanto gastei com netflix em dezembro?")?.texto).not.toContain("Spotify");
  });
  it("compra parcelada conta só a parcela do mês", () => {
    const d = dados(
      dezembro.filter((m) => m.data! <= "2026-12-27"),
      "2026-12-27",
    );
    expect(r("dá pra comprar um celular de 1500 em 10x?", d)?.texto).toContain("são 10 de R$ 150,00");
    expect(r("posso gastar 200?", d)?.texto).toMatch(/^Dá, sim\./);
  });
});
