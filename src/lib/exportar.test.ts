import { describe, expect, it } from "vitest";
import { paraCSV, textoSeguro } from "./exportar";
import type { TransacaoVista } from "./tipos-app";

const base: TransacaoVista = {
  anexos: 0,
  conferido: false,
  id: "1",
  tipo: "saida",
  valorCentavos: 2450,
  data: "2026-12-04",
  hora: null,
  descricao: "Uber",
  categoria: "Transporte",
  categoriaId: null,
  categoriaCor: null,
  categoriaIcone: null,
  pessoa: null,
  pessoaId: null,
  contaId: null,
  contaNome: "Conta principal",
  contaDestinoId: null,
  observacao: null,
  origem: "manual",
  criadoEm: "2026-12-04T10:00:00Z",
  status: "pago",
  prioridade: "media",
  responsavelId: null,
  vencimento: null,
  centroCustoId: null,
  centroCusto: "Marketing",
  empreendimentoId: null,
  empreendimento: null,
};

describe("exportação", () => {
  it("neutraliza fórmulas em textos (injeção em planilha)", () => {
    expect(textoSeguro('=HYPERLINK("http://x")')).toBe('\'=HYPERLINK("http://x")');
    expect(textoSeguro("+55 11")).toBe("'+55 11");
    expect(textoSeguro("-1")).toBe("'-1");
    expect(textoSeguro("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(textoSeguro("Mercado")).toBe("Mercado");
  });

  it("gera CSV com ; vírgula decimal e gasto negativo", () => {
    const csv = paraCSV([
      { ...base, formaPagamento: "pix" },
      { ...base, id: "2", tipo: "entrada", valorCentavos: 10000, descricao: "=1+1" },
    ]);
    const linhas = csv.replace(/^﻿/, "").split("\r\n");
    expect(linhas[0]).toBe("Data;Hora;Descrição;Tipo;Categoria;Pessoa;Conta;Empreendimento;Centro de custo;Forma de pagamento;Valor;Nota");
    expect(linhas[1]).toBe("04/12/2026;;Uber;Gasto;Transporte;;Conta principal;;Marketing;Pix;-24,50;");
    expect(linhas[2]).toContain(";'=1+1;Entrada;");
    expect(linhas[2]).toContain(";100,00;");
  });
});
