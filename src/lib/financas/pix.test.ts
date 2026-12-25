import { describe, expect, it } from "vitest";
import { crc16, normalizarChave, payloadPix } from "./pix";

describe("pix", () => {
  it("bate com o exemplo do manual do BR Code do Banco Central", () => {
    expect(payloadPix({ chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Fulano de Tal", cidade: "BRASILIA" })).toBe(
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D",
    );
  });
  it("CRC16 conhecido", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
  it("inclui valor e descrição sem acento", () => {
    const p = payloadPix({ chave: "+5511999998888", nome: "João Ninguém", cidade: "São Paulo", valorCentavos: 4250, descricao: "Pizza de sábado" });
    expect(p).toContain("540542.50");
    expect(p).toContain("Pizza de sabado");
    expect(p).toContain("5912Joao Ninguem");
    expect(p).toContain("6009Sao Paulo");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
  it("normaliza a chave", () => {
    expect(normalizarChave("(11) 99999-8888")).toEqual({ chave: "+5511999998888", tipo: "telefone" });
    expect(normalizarChave("Fulano@Email.com")).toEqual({ chave: "fulano@email.com", tipo: "email" });
    expect(normalizarChave("529.982.247-25")).toEqual({ chave: "52998224725", tipo: "cpf" });
    expect(normalizarChave("111.111.111-11")).toBeNull();
    expect(normalizarChave("12.345.678/0001-95")?.tipo).toBe("cnpj");
    expect(normalizarChave("abc")).toBeNull();
    // Exemplo da Receita para o CNPJ com letras
    expect(normalizarChave("12.ABC.345/01DE-35")).toEqual({ chave: "12ABC34501DE35", tipo: "cnpj" });
    expect(normalizarChave("12.345.678/0001-90")).toBeNull();
  });
  it("chave longa com descrição longa cabe no campo", () => {
    const p = payloadPix({ chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Fulano", cidade: "Recife", descricao: "x".repeat(60) });
    expect(p.slice(6, 10)).toBe("2699");
    expect(p.slice(109, 117)).toBe("52040000");
  });
});
