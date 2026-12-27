import { describe, expect, it } from "vitest";
import {
  disputada,
  efeitoNaConta,
  efeitoNoPar,
  partidaDoSaldo,
  saldoNoInicio,
  sugerirPares,
  tipoProvavel,
  type Candidato,
  type ItemParaCasar,
} from "./conciliacao";
import { lerExtratos, lerOFX } from "./ofx";

const cabecalho = "OFXHEADER:100\nDATA:OFXSGML\n";
const trn = (dt: string, v: string, memo: string) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${dt}<TRNAMT>${v}<FITID>1<MEMO>${memo}</STMTTRN>`;
const ofx = (corpo: string, saldo = "<LEDGERBAL><BALAMT>1500.00<DTASOF>20261210</LEDGERBAL>") =>
  `${cabecalho}<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>0341<ACCTID>12345-6789</BANKACCTFROM><BANKTRANLIST><DTSTART>20261201<DTEND>20261210${corpo}</BANKTRANLIST>${saldo}</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("leitura do extrato", () => {
  it("lê itens com sinal, período, saldo e só o final da conta", () => {
    const [e, ...resto] = lerExtratos(ofx(trn("20261204120000[-3:BRT]", "-1.234,56", "PIX  ENVIADO JOAO &amp; CIA") + trn("20261205", "65.00", "PIX CAIO")));
    expect(resto).toEqual([]);
    expect(e.itens).toEqual([
      { data: "2026-12-04", valorCentavos: -123456, descricao: "PIX ENVIADO JOAO & CIA" },
      { data: "2026-12-05", valorCentavos: 6500, descricao: "PIX CAIO" },
    ]);
    expect(e).toMatchObject({ inicio: "2026-12-01", fim: "2026-12-10", saldo: { centavos: 150000, data: "2026-12-10" } });
    expect(e.contaBanco).toBe("Banco 0341 · final 6789");
    expect(e.contaBanco).not.toContain("12345");
  });
  it("ignora linhas de saldo, valor zero e data impossível, mas não quem só começa com Saldo", () => {
    const corpo = [
      trn("20261201", "900.00", "SALDO ANTERIOR"),
      trn("20261202", "900.00", "S A L D O"),
      trn("20261203", "0.00", "TARIFA"),
      trn("20261340", "-5.00", "DATA ERRADA"),
      trn("20261204", "-10.00", "Saldo de Roupas Loja"),
    ].join("");
    expect(lerExtratos(ofx(corpo))[0].itens.map((i) => i.descricao)).toEqual(["Saldo de Roupas Loja"]);
    expect(lerOFX(ofx(corpo))).toHaveLength(2);
  });
  it("usa as datas dos itens quando o período do banco não cobre todos; sem saldo, devolve null", () => {
    const [e] = lerExtratos(ofx(trn("20261130", "-1.00", "A") + trn("20261215", "-1.00", "B"), ""));
    expect(e).toMatchObject({ inicio: "2026-11-30", fim: "2026-12-15", saldo: null });
  });
  it("separa duas contas no mesmo arquivo, e lê XML com cartão", () => {
    const duas = ofx(trn("20261204", "-1.00", "A")) + ofx(trn("20261205", "-2.00", "B"));
    expect(lerExtratos(duas).map((e) => e.itens.length)).toEqual([1, 1]);
    const cartao = `<OFX><CCSTMTRS><CCACCTFROM><ACCTID>5555</ACCTID></CCACCTFROM><BANKTRANLIST><STMTTRN><DTPOSTED>20261204</DTPOSTED><TRNAMT>-9.90</TRNAMT><MEMO>SPOTIFY</MEMO></STMTTRN></BANKTRANLIST></CCSTMTRS></OFX>`;
    expect(lerExtratos(cartao)).toMatchObject([{ contaBanco: "final 5555", itens: [{ valorCentavos: -990 }] }]);
  });
  it("arquivo que não é extrato não vira nada", () => {
    expect(lerExtratos("oi, tudo bem?")).toEqual([]);
  });
});

describe("efeito na conta", () => {
  it("entrada soma; gasto e investimento tiram; transferência tira de uma e põe na outra", () => {
    const t = { valorCentavos: 100, contaId: "a", contaDestinoId: null };
    expect(efeitoNaConta({ ...t, tipo: "entrada" }, "a")).toBe(100);
    expect(efeitoNaConta({ ...t, tipo: "saida" }, "a")).toBe(-100);
    expect(efeitoNaConta({ ...t, tipo: "investimento" }, "a")).toBe(-100);
    expect(efeitoNaConta({ ...t, tipo: "saida" }, "b")).toBe(0);
    const tr = { ...t, tipo: "transferencia" as const, contaDestinoId: "b" };
    expect([efeitoNaConta(tr, "a"), efeitoNaConta(tr, "b"), efeitoNaConta(tr, "c")]).toEqual([-100, 100, 0]);
  });
});

describe("sugestão de pares", () => {
  const item = (id: string, data: string, valorCentavos: number, descricao = "PIX"): ItemParaCasar => ({ id, data, valorCentavos, descricao });
  const cand = (id: string, data: string | null, efeito: number, extra: Partial<Candidato> = {}): Candidato => ({
    id,
    data,
    efeito,
    descricao: id,
    status: "pago",
    ...extra,
  });

  it("mesmo valor, mesmo sentido e data próxima", () => {
    expect(sugerirPares([item("i", "2026-12-05", -2000)], [cand("t", "2026-12-04", -2000)])).toEqual([{ item: "i", transacao: "t", dias: 1, certeza: true }]);
    expect(sugerirPares([item("i", "2026-12-05", -2000)], [cand("t", "2026-12-04", 2000)])).toEqual([]);
    expect(sugerirPares([item("i", "2026-12-05", -2000)], [cand("t", "2026-12-04", -2001)])).toEqual([]);
    expect(sugerirPares([item("i", "2026-12-20", -2000)], [cand("t", "2026-12-04", -2000)])).toEqual([]);
    expect(sugerirPares([item("i", "2026-12-05", -2000)], [cand("t", "2026-12-04", -2000, { status: "cancelado" })])).toEqual([]);
  });
  it("cada lançamento serve a um item só", () => {
    const pares = sugerirPares([item("i1", "2026-12-05", -500), item("i2", "2026-12-05", -500)], [cand("t", "2026-12-05", -500)]);
    expect(pares).toHaveLength(1);
  });
  it("o nome decide entre valores iguais; sem nome, não dá certeza", () => {
    const cands = [cand("t1", "2026-12-05", -5000, { descricao: "Mercado" }), cand("t2", "2026-12-04", -5000, { descricao: "Aluguel", pessoa: "Caio" })];
    expect(sugerirPares([item("i", "2026-12-05", -5000, "PIX ENVIADO CAIO SILVA")], cands)).toMatchObject([{ transacao: "t2", certeza: true }]);
    expect(sugerirPares([item("i", "2026-12-05", -5000, "PIX ENVIADO")], cands)).toMatchObject([{ transacao: "t1", certeza: false }]);
  });
  it("conta em aberto casa pelo vencimento; lançamento sem data pede para conferir", () => {
    const aberta = cand("t", "2026-11-20", -9000, { status: "aprovado", vencimento: "2026-12-10" });
    expect(sugerirPares([item("i", "2026-12-11", -9000)], [aberta])).toMatchObject([{ dias: 1, certeza: true }]);
    expect(sugerirPares([item("i", "2026-12-11", -9000)], [cand("t", null, -9000)])).toMatchObject([{ dias: null, certeza: false }]);
  });
  it("o par que a pessoa negou não volta, e o próximo possível aparece", () => {
    const cands = [cand("t1", "2026-12-05", -500), cand("t2", "2026-12-07", -500)];
    const i = [item("i", "2026-12-05", -500)];
    expect(sugerirPares(i, cands, new Set(["i|t1"]))).toMatchObject([{ transacao: "t2" }]);
    expect(sugerirPares(i, cands, new Set(["i|t1", "i|t2"]))).toEqual([]);
  });
  it("o tipo de comércio decide quando os nomes são diferentes", () => {
    const itens = [item("posto", "2026-12-05", -5000, "POSTO SHELL SAO PAULO"), item("vivo", "2026-12-05", -5000, "VIVO MOVEL")];
    const cands = [cand("c", "2026-12-05", -5000, { descricao: "celular" }), cand("g", "2026-12-05", -5000, { descricao: "gasolina" })];
    expect(sugerirPares(itens, cands).find((p) => p.item === "posto")).toMatchObject({ transacao: "g", certeza: true });
    expect(sugerirPares(itens, cands).find((p) => p.item === "vivo")).toMatchObject({ transacao: "c" });
  });
  it("dois itens diferentes do extrato e um lançamento só: pede para conferir", () => {
    const itens = [item("a", "2026-12-22", -6000, "LOJA A"), item("b", "2026-12-22", -6000, "LOJA B")];
    expect(sugerirPares(itens, [cand("t", "2026-12-22", -6000, { descricao: "presente" })])).toMatchObject([{ certeza: false }]);
    // Com dois lançamentos também: não dá para saber qual é de qual, e o segundo não vira certo por sobra.
    const dois = [cand("t", "2026-12-22", -6000, { descricao: "presente" }), cand("u", "2026-12-22", -6000, { descricao: "lembrança" })];
    expect(sugerirPares(itens, dois).map((p) => p.certeza)).toEqual([false, false]);
  });
  it("palavras genéricas do extrato não contam como nome parecido", () => {
    const p = sugerirPares([item("i", "2026-12-09", -100, "COMPRA CARTAO DEBITO")], [cand("t", "2026-12-04", -100, { descricao: "Compra no cartão" })]);
    expect(p).toMatchObject([{ dias: 5, certeza: false }]);
  });
});

describe("compra do cartão anotada noutra conta", () => {
  const t = { tipo: "saida" as const, valorCentavos: 900, contaId: "corrente", data: "2026-12-10" };
  it("serve de par no cartão; sem a marca, não", () => {
    expect([efeitoNoPar({ ...t, anotadaFora: true }, "cartao"), efeitoNoPar(t, "cartao"), efeitoNoPar(t, "corrente")]).toEqual(
      [-900, -0, -900].map((v) => v || 0),
    );
  });
  it("com um gasto igual por perto no outro banco, sugere sem certeza", () => {
    const i = (data: string, contaId = "corrente", valorCentavos = -900) => [{ data, contaId, valorCentavos }];
    expect([i("2026-12-12"), i("2026-12-20"), i("2026-12-10", "outra"), i("2026-12-10", "corrente", -901), []].map((l) => disputada(t, l))).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    const par = (disputada: boolean) =>
      sugerirPares(
        [{ id: "i", data: "2026-12-10", valorCentavos: -900, descricao: "LANCHES MODELO" }],
        [{ id: "t", data: "2026-12-10", status: "pago", efeito: -900, descricao: "lanche", disputada }],
      );
    expect([par(false), par(true)].map(([p]) => p.certeza)).toEqual([true, false]);
  });
});

describe("tipo provável e saldo inicial", () => {
  it("adivinha aplicação, resgate e transferência própria", () => {
    expect(tipoProvavel(-100, "APLICACAO CDB")).toBe("investimento");
    expect(tipoProvavel(-100, "PADARIA")).toBe("saida");
    expect(tipoProvavel(100, "RESGATE CDB")).toBe("transferencia");
    expect(tipoProvavel(100, "PIX RECEBIDO")).toBe("entrada");
    expect(tipoProvavel(-100, "TED MESMA TITULARIDADE")).toBe("transferencia");
  });
  it("pagamento da fatura visto do cartão não é dinheiro que entrou; estorno é", () => {
    expect(tipoProvavel(100, "Pagamento recebido", true)).toBe("transferencia");
    expect(tipoProvavel(100, "Estorno de compra", true)).toBe("entrada");
    expect(tipoProvavel(100, "Pagamento recebido")).toBe("entrada");
  });
  it("volta do saldo do banco até o começo do período", () => {
    const e = { itens: [{ valorCentavos: -2000 }, { valorCentavos: 500 }], inicio: "2026-12-01", fim: "2026-12-10" };
    expect(saldoNoInicio({ ...e, saldo: { centavos: 10000, data: "2026-12-10" } })).toEqual({ centavos: 11500, data: "2026-12-01" });
    expect(saldoNoInicio({ ...e, saldo: { centavos: 10000, data: "2026-12-05" } })).toBeNull();
    expect(saldoNoInicio({ ...e, saldo: null })).toBeNull();
  });
  it("parte do primeiro lançamento, e não de meses antes", () => {
    const e = { inicio: "2026-10-01", fim: "2026-12-10" };
    expect(partidaDoSaldo(e, "2026-12-04")).toBe("2026-12-04");
    expect(partidaDoSaldo(e, "2026-08-01")).toBe("2026-10-01");
    expect(partidaDoSaldo(e, "2026-12-20")).toBe("2026-10-01");
    expect(partidaDoSaldo(e, null)).toBe("2026-10-01");
  });
});
