import { describe, expect, it } from "vitest";
import { lerComprovante } from "./comprovante";

const HOJE = "2026-12-12";

describe("comprovante compartilhado", () => {
  it("Pix enviado", () => {
    const r = lerComprovante("Comprovante de transferência\nPix enviado\nR$ 50,00\n\nPara\nJOÃO DA SILVA\nCPF ***.123.456-**\nData: 11/12/2026 14:32", HOJE);
    expect(r).toEqual({ tipo: "saida", valorCentavos: 5000, data: "2026-12-11", descricao: "João da Silva", pessoa: "João da Silva", formaPagamento: "pix" });
  });
  it("Pix recebido com rótulo na mesma linha", () => {
    const r = lerComprovante("Você recebeu um Pix de R$ 1.250,90\nDe: Maria Souza\n10/12/2026", HOJE);
    expect(r).toEqual({ tipo: "entrada", valorCentavos: 125090, data: "2026-12-10", descricao: "Maria Souza", pessoa: "Maria Souza", formaPagamento: "pix" });
  });
  it("sem nome nem data", () => {
    expect(lerComprovante("Pagamento de boleto efetuado R$ 89,90", HOJE)).toEqual({
      tipo: "saida",
      valorCentavos: 8990,
      data: HOJE,
      descricao: "Pagamento",
      pessoa: null,
      formaPagamento: "boleto",
    });
  });
  it("texto livre", () => {
    expect(lerComprovante("uber 23,50 ontem", HOJE)?.valorCentavos).toBe(2350);
  });
  it("data futura é ignorada", () => {
    expect(lerComprovante("Pix enviado R$ 10,00 agendado para 20/12/2026", HOJE)?.data).toBe(HOJE);
  });
});

// Textos no formato dos bancos, com nomes inventados.
const DOS_BANCOS: [string, string, number, string, string][] = [
  [
    `Comprovante de transferência
11 DEZ 2026 - 14:32:10
Valor
R$ 50,00
Tipo de transferência
Pix
Destino
Nome
João da Silva
CPF
•••.123.456-••
Instituição
BCO DO BRASIL S.A.
Origem
Nome
Pessoa Exemplo`,
    "saida",
    5000,
    "2026-12-11",
    "João da Silva",
  ],
  [
    `Comprovante Pix
Pix recebido
R$ 120,00
10/12/2026 às 08:10
Destino
Nome: Pessoa Exemplo
Origem
Nome: Ana Lima
Instituição: Nu Pagamentos`,
    "entrada",
    12000,
    "2026-12-10",
    "Ana Lima",
  ],
  [
    `Pix realizado com sucesso
Valor: R$ 35,90
Quem recebeu
Padaria Central LTDA
Quem pagou
Pessoa Exemplo
Data e hora: 09/12/2026 07:30`,
    "saida",
    3590,
    "2026-12-09",
    "Padaria Central Ltda",
  ],
  [
    `Comprovante de pagamento
Pagamento de boleto
Beneficiário: ENEL DISTRIBUICAO SAO PAULO
Vencimento 15/12/2026
Data do pagamento 11/12/2026
Valor do documento R$ 180,00
Multa R$ 3,60
Valor pago R$ 183,60`,
    "saida",
    18360,
    "2026-12-11",
    "Enel Distribuicao Sao Paulo",
  ],
  [`Você enviou R$ 20,00 para Caio Souza via Pix em 12/12/2026.`, "saida", 2000, "2026-12-12", "Caio Souza"],
  [`Você recebeu uma transferência de R$ 1.000,00 de Beatriz Alves.`, "entrada", 100000, "2026-12-12", "Beatriz Alves"],
  [`Compra aprovada no cartão final 1234: R$ 45,90 em PADARIA DO ZE em 12/12 às 08:15`, "saida", 4590, "2026-12-12", "Padaria do Ze"],
  [`Transferência enviada! Você transferiu R$ 15 pro Pedro`, "saida", 1500, "2026-12-12", "Pedro"],
];
describe("comprovantes no formato dos bancos", () => {
  it.each(DOS_BANCOS)("%#", (texto, tipo, valorCentavos, data, descricao) => {
    expect(lerComprovante(texto, HOJE)).toMatchObject({ tipo, valorCentavos, data, descricao });
  });
  it("aviso no rodapé não vira nome de pessoa", () => {
    expect(lerComprovante("Pix enviado R$ 10,00\nPara mais informações, ligue para a central\n3 setores atendem", HOJE)).toMatchObject({
      pessoa: null,
      data: HOJE,
    });
  });
});
