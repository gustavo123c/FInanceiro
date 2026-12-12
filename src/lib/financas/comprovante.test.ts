import { describe, expect, it } from "vitest";
import { lerComprovante } from "./comprovante";

const HOJE = "2026-12-12";

describe("comprovante compartilhado", () => {
  it("Pix enviado", () => {
    const r = lerComprovante("Comprovante de transferência\nPix enviado\nR$ 50,00\n\nPara\nJOÃO DA SILVA\nCPF ***.123.456-**\nData: 11/12/2026 14:32", HOJE);
    expect(r).toEqual({ tipo: "saida", valorCentavos: 5000, data: "2026-12-11", descricao: "João da Silva", pessoa: "João da Silva" });
  });
  it("Pix recebido com rótulo na mesma linha", () => {
    const r = lerComprovante("Você recebeu um Pix de R$ 1.250,90\nDe: Maria Souza\n10/12/2026", HOJE);
    expect(r).toEqual({ tipo: "entrada", valorCentavos: 125090, data: "2026-12-10", descricao: "Maria Souza", pessoa: "Maria Souza" });
  });
  it("sem nome nem data", () => {
    expect(lerComprovante("Pagamento de boleto efetuado R$ 89,90", HOJE)).toEqual({
      tipo: "saida",
      valorCentavos: 8990,
      data: HOJE,
      descricao: "Pagamento",
      pessoa: null,
    });
  });
  it("texto livre", () => {
    expect(lerComprovante("uber 23,50 ontem", HOJE)?.valorCentavos).toBe(2350);
  });
  it("data futura é ignorada", () => {
    expect(lerComprovante("Pix enviado R$ 10,00 agendado para 20/12/2026", HOJE)?.data).toBe(HOJE);
  });
});
