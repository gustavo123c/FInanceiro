import { describe, expect, it } from "vitest";
import { montarTarefas, type LancamentoAberto } from "./tarefas";

const conta = (id: string, vencimento: string | null, extra: Partial<LancamentoAberto> = {}): LancamentoAberto => ({
  id,
  descricao: id,
  tipo: "saida",
  valorCentavos: 1000,
  vencimento,
  data: null,
  ...extra,
});
const fixa = { id: "r", descricao: "Internet", tipo: "saida", valorCentavos: 9900, proximaData: "2027-01-22", ativa: true };
const base = { hoje: "2027-01-20", dias: 15, emAberto: [], naEspera: [], recorrencias: [], diaDaFatura: null };

describe("o que fazer agora", () => {
  it("atrasadas primeiro, depois por dia; longe demais e pausada ficam de fora", () => {
    const l = montarTarefas({
      ...base,
      emAberto: [conta("perto", "2027-01-25"), conta("vencida", "2027-01-10"), conta("longe", "2027-03-01")],
      recorrencias: [fixa, { ...fixa, id: "p", ativa: false }],
    });
    expect(l.map((t) => [t.chave, t.atrasada])).toEqual([
      ["conta-vencida", true],
      ["fixa-r", false],
      ["conta-perto", false],
    ]);
  });

  it("na espera vem no fim, do maior para o menor, sem repetir quem já tem vencimento", () => {
    const comDia = conta("a", "2027-01-21");
    const l = montarTarefas({ ...base, emAberto: [comDia], naEspera: [conta("menor", null), comDia, conta("maior", null, { valorCentavos: 5000 })] });
    expect(l.map((t) => t.chave)).toEqual(["conta-a", "espera-maior", "espera-menor"]);
  });

  it("a fatura que já passou neste mês vale para o próximo, no último dia dos meses curtos", () => {
    expect(montarTarefas({ ...base, hoje: "2027-01-31", dias: 30, diaDaFatura: 30 })[0]).toMatchObject({ chave: "fatura", data: "2027-02-28" });
    expect(montarTarefas({ ...base, diaDaFatura: 20 })[0].data).toBe("2027-01-20");
  });
});
