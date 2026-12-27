import { describe, expect, it } from "vitest";
import { responderLocal, type DadosAssistente } from "./assistente";
import { comprasDoCartao, montarCartao } from "./cartao";
import type { Movimento } from "./tipos";

const hoje = "2026-12-27";
const mov = (id: string, data: string, valorCentavos: number, x: Partial<Movimento> = {}): Movimento => ({
  id,
  tipo: "saida",
  data,
  valorCentavos,
  descricao: "Tênis",
  formaPagamento: "credito",
  ...x,
});
const movs = [mov("1", "2026-12-12", 9000), mov("2", "2027-01-12", 7500, { descricao: "Curso (2/2)" })];
const cartao = (fechamento: number | null) => montarCartao({ compras: comprasDoCartao(movs, new Set()), fechamento, vencimento: 10, hoje });
const cofre = { inicialCentavos: 0, criadoEm: hoje };
const d: DadosAssistente = {
  movs: [mov("1", "2026-12-12", 9000)],
  espera: [],
  recorrencias: [],
  projecao: null,
  hoje,
  modo: "por_compra",
  cartao: cartao(3),
  cofrinhos: [
    { id: "a", nome: "Viagem", objetivoCentavos: 200000, guardado: 60000, prazo: "2027-07-31", ...cofre },
    { id: "b", nome: "Notebook", objetivoCentavos: 100000, guardado: 100000, prazo: null, ...cofre },
  ],
};
const texto = (p: string, x: Partial<DadosAssistente> = {}) => responderLocal(p, { ...d, ...x })?.texto.replace(/\u00a0/g, " ");

describe("Pergunte: cofrinhos e cartão", () => {
  it("fala de um cofrinho ou de todos", () => {
    expect(texto("quanto falta pra viagem?")).toBe("Viagem: R$ 600,00 de R$ 2.000,00, faltam R$ 1.400,00. São R$ 200,00 por mês até 31/07/2027.");
    expect(texto("quanto já guardei no notebook?")).toBe("Notebook: objetivo alcançado, com R$ 1.000,00.");
    expect(texto("como estão meus cofrinhos?")).toBe("Você tem R$ 1.600,00 em 2 cofrinhos.");
    expect(texto("meus cofrinhos", { cofrinhos: [] })).toContain("ainda não tem nenhum cofrinho");
  });
  it("fala da fatura", () => {
    expect(texto("quanto está minha fatura?")).toBe("A fatura aberta está em R$ 90,00 e fecha em 7 dias, com vencimento em 10/01.");
    expect(texto("quanto está a fatura", { cartao: cartao(null) })).toContain("No cartão, este mês, são R$ 90,00.");
    expect(texto("qual o melhor dia pra comprar?")).toContain("A partir de 03/01");
  });
  it("não rouba as outras perguntas", () => {
    expect(texto("quanto gastei com tênis?")).toContain("R$ 90,00");
    expect(texto("quanto paguei de fatura?") ?? "").not.toContain("fatura aberta");
  });
});
