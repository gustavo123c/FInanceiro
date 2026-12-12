import { describe, expect, it } from "vitest";
import { agruparPorPessoa, linkWhatsApp, mensagemCobranca } from "./cobranca";

const item = (id: string, pessoa: string | null, descricao: string, valorCentavos: number) => ({ id, tipo: "entrada", pessoa, descricao, valorCentavos });

describe("cobrança da espera", () => {
  it("agrupa por pessoa sem diferenciar maiúsculas, maior total primeiro", () => {
    const g = agruparPorPessoa([item("1", "Zeca", "Almoço", 4000), item("2", null, "Ana", 9000), item("3", "zeca", "Uber", 2500)]);
    expect(g.map((d) => [d.nome, d.total, d.itens.length])).toEqual([
      ["Ana", 9000, 1],
      ["Zeca", 6500, 2],
    ]);
  });

  it("mensagem lista os itens quando há mais de um", () => {
    const [d] = agruparPorPessoa([item("1", "Zeca Souza", "Almoço", 4000), item("2", "Zeca Souza", "Uber", 2500)]);
    const m = mensagemCobranca(d);
    expect(m).toContain("Oi, Zeca!");
    expect(m).toContain("R$ 65,00");
    expect(m).toContain("• Almoço: R$ 40,00");
  });

  it("não repete a descrição quando ela é o próprio nome", () => {
    const [d] = agruparPorPessoa([item("1", null, "Zeca", 6500)]);
    expect(mensagemCobranca(d)).toBe("Oi, Zeca! Tudo bem? Passando para lembrar dos R$ 65,00 que ficaram em aberto.\nQuando puder, me avisa. Obrigado!");
  });

  it("link do WhatsApp sem número, com texto codificado", () => {
    expect(linkWhatsApp("Oi & tchau")).toBe("https://wa.me/?text=Oi%20%26%20tchau");
  });
});
