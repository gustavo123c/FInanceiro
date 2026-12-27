import { describe, expect, it } from "vitest";
import { lerFrase } from "./frase";

const ler = (frase: string) => lerFrase(frase, "saida", "2026-12-27", []);

describe("pagar um comércio não cadastra uma pessoa", () => {
  it.each([
    ["pix pra padaria 20", "Padaria", "Alimentação"],
    ["pix 25 para lanchonete da esquina", "Lanchonete da esquina", "Alimentação"],
    ["pix 20 pro bar do Zé", "Bar do Zé", "Lazer"],
    ["paguei 60 pro barbeiro", "Barbeiro", "Beleza"],
    ["paguei 180 pra enel", "Enel", "Moradia"],
    ["30 para gasolina", "Gasolina", "Combustível"],
    ["50 pra casas bahia", "Casas bahia", "Compras"],
    ["pix 45 pra Loja Exemplo", "Loja Exemplo", "Compras"],
  ])("%s", (frase, descricao, categoria) => {
    expect(ler(frase)).toMatchObject({ tipo: "saida", descricao, categoria, pessoa: null });
  });
  it.each([
    ["pix pra Ana 50", "Ana"],
    ["paguei 100 pra minha mãe", "Mãe"],
    ["pix 30 pra Ana Leite", "Ana Leite"],
    ["pix 40 pro João Mercado", "João Mercado"],
    ["pix 30 pra Marisa", "Marisa"],
  ])("gente continua sendo gente: %s", (frase, pessoa) => {
    expect(ler(frase)).toMatchObject({ pessoa, categoria: "Transferência para pessoas" });
  });
});
