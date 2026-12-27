// Arquivos como os bancos exportam (dados inventados). Os dois leitores precisam chegar aos mesmos valores.
import { describe, expect, it } from "vitest";
import { detectarColunasExtrato, lerExtratoCSV, sinalTrocado } from "./extrato";
import { adivinharColunas, detectarColunas } from "./planilha-colunas";
import { lerCSV } from "./planilha-celulas";
import { lerPlanilha, sentidoProvavel } from "./planilha";

const hoje = "2026-12-25";
const F: Record<string, string> = {
  nubankConta: `Data,Valor,Identificador,Descrição
01/12/2026,3000.00,6f1a,Transferência recebida pelo Pix - ANA - 123
02/12/2026,-45.90,6f1b,Compra no débito - PADARIA
03/12/2026,-1200.00,6f1c,Pagamento de fatura`,
  nubankFatura: `date,title,amount
2026-12-01,Uber *Trip,25.50
2026-12-03,Pagamento recebido,-1200.00
2026-12-04,Loja - 1/3,"1,250.00"`,
  inter: ` Extrato Conta Corrente
Conta ;12345678
Período ;01/12/2026 a 20/12/2026
Saldo ;1.234,56

Data Lançamento;Histórico;Descrição;Valor;Saldo
20/12/2026;Pix enviado ;Fulano De Tal;-50,00;1.234,56
19/12/2026;Pix recebido;Ana;1.500,00;1.284,56`,
  c6: `EXTRATO DE CONTA CORRENTE C6 BANK
Agência: 1 / Conta: 12345-6
Extrato gerado em 20/12/2026 - as informações deste extrato são válidas até a data de geração.

Extrato de 01/12/2026 a 20/12/2026

Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
01/12/2026,01/12/2026,Pix recebido de ANA,TRANSF ENVIADA PIX,100.00,0.00,500.00
02/12/2026,02/12/2026,Pix enviado para JOAO,TRANSF ENVIADA PIX,0.00,1250.50,-750.50`,
  bb: `"Data","Dependencia Origem","Histórico","Data do Balancete","Número do documento","Valor",
"30/11/2026","","Saldo Anterior","","0","100.00",
"01/12/2026","0000-0","Pix - Enviado","","120101","-35.00",
"02/12/2026","","Recebimento de Proventos","","1","4500.00",
"20/12/2026","","S A L D O","","0","4565.00",`,
  itau: `01/12/2026;PIX TRANSF ANA01/12;-35,00
02/12/2026;REMUNERACAO/SALARIO;4500,00
03/12/2026;SALDO DO DIA;4465,00`,
  bradesco: `Extrato de: Agência: 1 | Conta: 2-3 | Movimentação entre: 01/12/2026 e 20/12/2026
Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$);
30/11/2026;SALDO ANTERIOR;;;;1.000,00;
01/12/2026;PIX QR CODE DINAMICO;123;;35,00;965,00;
02/12/2026;TED RECEBIDA;124;2.500,00;;3.465,00;
Total;;;2.500,00;35,00;3.465,00;`,
  mercadopago: `INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
0,00;100,00;-35,00;65,00

RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
01-12-2026;Transferência Pix recebida Ana;1;100,00;100,00
02-12-2026;Pagamento Padaria;2;-35,00;65,00`,
  caixa: `Conta;Data_Mov;Nr_Doc;Historico;Valor;Deb_Cred
"1";"20261201";"0";"PIX ENVIADO";"35.00";"D"
"1";"20261202";"0";"CRED SALARIO";"4500.00";"C"`,
  picpay: `Data/Hora,Descrição,Valor
01/12/2026 10:22:33,Pagamento - Padaria,"- R$ 35,00"
02/12/2026 11:00:00,Pix recebido Ana,"+ R$ 1.100,00"`,
  xpFatura: `Data;Estabelecimento;Portador;Valor;Parcela
01/12/2026;UBER;FULANO;R$ 25,50;-
02/12/2026;LOJA;FULANO;R$ 1.250,00;1 de 3
03/12/2026;Pagamentos Validos Normais;FULANO;R$ -900,00;-`,
  santander: `Data;Descrição;Docto;Situação;Crédito (R$);Débito (R$);Saldo (R$)
01/12/2026;PIX ENVIADO ANA;1;;;-35,00;965,00
02/12/2026;LIQUIDO DE VENCIMENTO;2;;4.500,00;;5.465,00`,
  sicoob: `DATA;HISTÓRICO;VALOR
01/12;PIX EMITIDO;35,00D
02/12;CRÉD.SALÁRIO;4.500,00C`,
  neon: `Data;Hora;Valor;Categoria;Descrição;Moeda Original
01/12/2026;10:00;-R$ 35,00;alimentação;Padaria;`,
};

/** Centavos, na ordem do arquivo: positivo entrou, negativo saiu. */
const ESPERADO: Record<string, number[]> = {
  nubankConta: [300000, -4590, -120000],
  nubankFatura: [-2550, 120000, -125000],
  inter: [-5000, 150000],
  c6: [10000, -125050],
  bb: [-3500, 450000],
  itau: [-3500, 450000],
  bradesco: [-3500, 250000],
  mercadopago: [10000, -3500],
  caixa: [-3500, 450000],
  picpay: [-3500, 110000],
  xpFatura: [-2550, -125000, 90000],
  santander: [-3500, 450000],
  sicoob: [-3500, 450000],
  neon: [-3500],
};

describe.each(Object.keys(F))("%s", (banco) => {
  const linhas = lerCSV(F[banco]);
  it("extrato da conta", () => {
    const colunas = detectarColunasExtrato(linhas);
    const lido = lerExtratoCSV(linhas, { ...colunas, hoje, inverter: sinalTrocado(linhas, colunas) })!;
    expect(lido.itens.map((i) => i.valorCentavos)).toEqual(ESPERADO[banco]);
    expect(lido.erros).toEqual([]);
    expect(lido.itens.every((i) => i.data.startsWith("2026-12") && i.descricao !== "Lançamento")).toBe(true);
  });
  it("planilha", () => {
    const { linhaCabecalho, mapa } = detectarColunas(linhas) ?? { linhaCabecalho: -1, mapa: adivinharColunas(linhas, hoje) };
    const itens = lerPlanilha(linhas, { hoje, mapa, linhaCabecalho, sentidoPositivo: sentidoProvavel(linhas, mapa, linhaCabecalho), categorias: [] });
    expect(itens.map((i) => (i.tipo === "saida" ? -i.valorCentavos! : i.valorCentavos))).toEqual(ESPERADO[banco]);
    expect(itens.every((i) => i.data?.startsWith("2026-12"))).toBe(true);
  });
});

describe("fatura do cartão", () => {
  it("pagar a fatura não vira ganho", () => {
    const linhas = lerCSV(F.nubankFatura);
    const { linhaCabecalho, mapa } = detectarColunas(linhas)!;
    const itens = lerPlanilha(linhas, { hoje, mapa, linhaCabecalho, sentidoPositivo: sentidoProvavel(linhas, mapa, linhaCabecalho), categorias: [] });
    expect(itens.map((i) => i.tipo)).toEqual(["saida", "transferencia", "saida"]);
  });
  it("conta de empresa com recebimentos e um pagamento não é confundida com fatura", () => {
    const linhas = lerCSV("Data;Descrição;Valor\n01/12/2026;ACME LTDA;500,00\n02/12/2026;Beta;300,00\n03/12/2026;Pagamento aluguel;-200,00");
    const colunas = detectarColunasExtrato(linhas);
    expect(sinalTrocado(linhas, colunas)).toBe(false);
    expect(sentidoProvavel(linhas, { data: 0, descricao: 1, valor: 2 }, 0)).toBe("entrada");
  });
});
