import { describe, expect, it } from "vitest";
import { sugerirCategoria } from "./categorias";
import { descricaoLimpa, nomeNoBanco } from "./nome-no-banco";

describe("área da compra pelo nome que o banco manda", () => {
  it.each([
    ["Compra no débito|IFD*Niko Lounge", "Alimentação"],
    ["Compra no débito|COXINHA E CIA DOS SALG", "Alimentação"],
    ["Compra no débito|QUIOSQUE DA ORLA", "Alimentação"],
    ["Compra no crédito|SABOR CASEIRO RESTAURAN", "Alimentação"],
    ["Compra no débito|POSTO AVENIDA LTDA", "Combustível"],
    ["Compra no débito|UBER *TRIP", "Transporte"],
    ["Compra no débito|99* CORRIDA", "Transporte"],
    ["Compra no débito|RP3* SEU ZITO BOTECO", "Lazer"],
    ["Compra no débito|VelhoBotequim", "Lazer"],
    ["COMPRA CARTAO DE DEBITO - DROGARIA MODELO", "Saúde"],
    ["Compra no débito|FERREIRA COSTA", "Moradia"],
    ["Compra no crédito via NuPay|SHOPEE", "Compras"],
    ["Transferência enviada pelo Pix|PADARIA BOM DIA LTDA", "Alimentação"],
    ["Transferência enviada pelo Pix|Barbearia do Tito", "Beleza"],
    ["Transferência enviada pelo Pix|Beltrano Exemplo da Silva", "Transferência para pessoas"],
    ["Pix enviado - Fulana Leite da Luz", "Transferência para pessoas"],
    ["Pagamento de fatura", "Cartão de crédito"],
    ["Dl *Uberrides", "Transporte"],
    ["Uber Uber *Trip Help.U", "Transporte"],
    ["Pop 10dez 00h09min", "Transporte"],
    ["99food *Fulano de Tal", "Alimentação"],
    ["Ebn*Spotify", "Assinaturas"],
    ["Mp *Lanches do Beco", "Alimentação"],
  ])("%s → %s", (descricao, area) => expect(sugerirCategoria(descricao)).toBe(area));

  it("sem pista não inventa: nem o cartão usado, nem nome de empresa desconhecida", () => {
    for (const d of ["Compra no cartão de crédito|XPTO 22", "Compra no débito|FULANA ALVES DA SIL", "Transferência enviada|XPTO BRASIL TECNOLOGIA LTDA."])
      expect(sugerirCategoria(d)).toBeNull();
  });
  it("o que a pessoa ensinou vale mais", () => {
    expect(sugerirCategoria("Compra no débito|FULANA ALVES DA SIL", [{ padrao: "fulana alves da sil", categoria: "Mercado" }])).toBe("Mercado");
  });
  it("texto escrito pela pessoa continua como antes", () => {
    for (const d of ["pix joana 50", "compra do mês", "pagamento cartão", "Ted Mosby", "pop corn", "3 * 5", "10*2 balas"]) expect(nomeNoBanco(d)).toBeNull();
    expect(sugerirCategoria("conta de luz")).toBe("Moradia");
  });
  it("o lançamento fica com o nome legível", () => {
    expect(descricaoLimpa("Compra no débito|COXINHA E CIA DOS SALG")).toBe("Coxinha e Cia dos Salg");
    expect(descricaoLimpa("Compra no débito|IFD*Niko Lounge")).toBe("iFood Niko Lounge");
    expect(descricaoLimpa("Pix enviado: Ana Exemplo 24/12")).toBe("Ana Exemplo 24/12");
    expect(["Dl *Uberrides", "Uber Uber *Trip Help.U", "Pop 06dez 14h32min", "99food *99food"].map(descricaoLimpa)).toEqual([
      "Uber",
      "Uber",
      "99 Pop",
      "99Food",
    ]);
    expect(descricaoLimpa("Pagamento de fatura")).toBe("Pagamento de fatura");
    // No cartão e no arquivo do banco vem só a loja, toda em maiúsculas.
    expect(["PADARIA MODELO E CIA", "IFD*BURGER EXEMPLO", "IOF", "Compra no débito|BAR"].map(descricaoLimpa)).toEqual([
      "Padaria Modelo e Cia",
      "iFood Burger Exemplo",
      "IOF",
      "BAR",
    ]);
  });
});
