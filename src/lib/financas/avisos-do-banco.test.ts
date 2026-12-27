import { describe, expect, it } from "vitest";
import { avisoSemLancamento, lerComprovante, pareceDoBanco } from "./comprovante";

const HOJE = "2026-12-27";

// Notificações copiadas do celular, com lojas e pessoas inventadas.
const AVISOS: [string, object][] = [
  [
    "Compra no crédito aprovada\nCompra de R$ 23,90 APROVADA em IFD*Sushi Exemplo para o cartão com final 1234.",
    { valorCentavos: 2390, descricao: "iFood Sushi Exemplo", formaPagamento: "credito" },
  ],
  ["Compra de R$ 12,50 APROVADA em DL *UberRides para o cartão com final 1234.", { valorCentavos: 1250, descricao: "Uber" }],
  [
    "Compra no débito aprovada. Compra de R$ 9,00 em Mercado Bom Preço foi aprovada.",
    { valorCentavos: 900, descricao: "Mercado Bom Preço", formaPagamento: "debito" },
  ],
  ["Compra de R$ 300,00 em 3x APROVADA em Loja Exemplo para o cartão com final 1234", { valorCentavos: 30000, descricao: "Loja Exemplo", parcelas: 3 }],
  [
    "Banco: Compra aprovada no seu cartao final 1234 - PADARIA EXEMPLO valor RS 12,50 em 27/12, as 08:15.",
    { valorCentavos: 1250, descricao: "Padaria Exemplo", data: HOJE },
  ],
  ["CARTAO FINAL 1234 COMPRA APROVADA 26/12 08:15 R$ 12,50 PADARIA EXEMPLO", { valorCentavos: 1250, descricao: "Padaria Exemplo", data: "2026-12-26" }],
  ["Compra cancelada: estorno de R$ 45,90 de LOJA EXEMPLO", { tipo: "entrada", valorCentavos: 4590, descricao: "Estorno Loja Exemplo", pessoa: null }],
  ["Você recebeu um Pix de ANA LIMA no valor de R$ 50,00", { tipo: "entrada", valorCentavos: 5000, pessoa: "Ana Lima" }],
  ["Pix enviado com sucesso para ANA LIMA, no valor de R$ 50,00", { tipo: "saida", valorCentavos: 5000, pessoa: "Ana Lima" }],
  ["Débito automático: ACADEMIA EXEMPLO R$ 99,90 em 27/12", { valorCentavos: 9990, descricao: "Academia Exemplo" }],
  ["Fatura paga\nRecebemos seu pagamento de R$ 80,00.", { valorCentavos: 8000, descricao: "Pagamento da fatura" }],
];

describe("avisos do banco", () => {
  it.each(AVISOS)("%s", (texto, esperado) => {
    expect(pareceDoBanco(texto)).toBe(true);
    expect(lerComprovante(texto, HOJE)).toMatchObject({ tipo: "saida", data: HOJE, ...esperado });
  });
  it.each([
    ["Compra negada\nSua compra de R$ 50,00 em LOJA X não foi aprovada por falta de limite.", /não foi aprovada/],
    ["Sua fatura fechou no valor de R$ 210,00 e vence em 10/01", /aviso da fatura/],
    ["Seu saldo é de R$ 120,00", /saldo/],
  ])("não vira gasto: %s", (texto, motivo) => {
    expect(pareceDoBanco(texto)).toBe(true);
    expect(avisoSemLancamento(texto)).toMatch(motivo);
    expect(lerComprovante(texto, HOJE)).toBeNull();
  });
  it("frase escrita pela pessoa segue como frase", () => {
    for (const t of ["uber 23,50 ontem", "mercado R$ 80", "pix pra Ana R$ 50", "paguei a fatura R$ 80"]) expect(pareceDoBanco(t)).toBe(false);
  });
});
