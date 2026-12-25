// Do pedido da API para as linhas do banco, com as mesmas regras da tela de lançar. Sem banco: o contexto vem pronto.
import type { z } from "zod";
import { type RegraCategorizacao, categoriaDaLista, comNomesDasCategorias, sugerirCategoria } from "../financas/categorias";
import { dizerData, dizerVencimento, lerFraseFalada } from "../financas/frase";
import { lerVarias } from "../financas/varias";
import { formatarBRL } from "../financas/dinheiro";
import { capitalizar, normalizar } from "../financas/texto";
import { esquemaLancamento, linhaDoLancamento, linhasDoEnvio, numeroDeParcelas, temCategoria } from "../lancamentos/regras";
import type { Lancamento, NovoLancamento } from "./contrato";

export interface Contexto {
  empresa: { id: string; nome: string };
  chave: { nome: string; pode_lancar: boolean; expira_em: string };
  modo_cartao: "por_compra" | "so_fatura";
  categorias: { id: string; nome: string }[];
  contas: { id: string; nome: string; tipo: string; saldo_centavos: number }[];
  regras: RegraCategorizacao[];
}

export class PedidoRecusado extends Error {}

/** Procura pelo id ou pelo nome, sem ligar para acento e maiúscula. */
function achar<T extends { id: string; nome: string }>(lista: T[], pedido: string, oque: string): T {
  const norm = normalizar(pedido);
  const achado = lista.find((x) => x.id === pedido) ?? lista.find((x) => normalizar(x.nome) === norm);
  if (!achado) throw new PedidoRecusado(`Não existe ${oque} “${pedido}”. Opções: ${lista.map((x) => x.nome).join(", ")}.`);
  return achado;
}

export function montarPedido(p: z.infer<typeof NovoLancamento>, c: Contexto, agora: { hoje: string; hora: string }, envioId: string | null) {
  const regras = comNomesDasCategorias(
    c.regras,
    c.categorias.map((x) => x.nome),
  );
  const varias = p.texto && !p.valor_centavos ? lerVarias(p.texto, p.tipo ?? "saida", agora.hoje, regras) : null;
  if (varias) throw new PedidoRecusado(`O texto tem ${varias.length} lançamentos: ${varias.map((v) => v.descricao).join(", ")}. Mande um de cada vez.`);
  const lida = p.texto ? lerFraseFalada(p.texto, p.tipo ?? "saida", agora.hoje, regras) : null;
  const valorCentavos = p.valor_centavos ?? lida?.valorCentavos;
  if (!valorCentavos) throw new PedidoRecusado("Não achei o valor no texto. Escreva, por exemplo, “uber 24,50”.");
  const tipo = p.tipo ?? lida?.tipo ?? "saida";
  const descricao = p.descricao ?? lida?.descricao ?? p.texto ?? "";
  const pessoa = p.pessoa !== undefined ? p.pessoa : (lida?.pessoa ?? null);

  const sugerida = tipo === "saida" && p.categoria === undefined ? (lida?.categoria ?? sugerirCategoria(descricao, regras)) : null;
  const nomeSugerido = categoriaDaLista(
    sugerida,
    c.categorias.map((x) => x.nome),
  );
  const categoria =
    p.categoria && temCategoria(tipo) ? achar(c.categorias, p.categoria, "a categoria") : (c.categorias.find((x) => x.nome === nomeSugerido) ?? null);
  if (tipo === "transferencia" && !p.conta_destino) throw new PedidoRecusado("Transferência precisa de conta_destino.");
  const conta = p.conta ? achar(c.contas, p.conta, "a conta") : (c.contas[0] ?? null);
  const destino = tipo === "transferencia" ? achar(c.contas, p.conta_destino!, "a conta") : null;
  if (destino && destino.id === conta?.id) throw new PedidoRecusado("A transferência precisa de duas contas diferentes.");

  const lido = esquemaLancamento.safeParse({
    tipo,
    valorCentavos,
    data: p.data !== undefined ? p.data : lida ? lida.data : agora.hoje,
    descricao: descricao.slice(0, 120),
    categoriaId: categoria?.id ?? null,
    pessoa,
    contaId: conta?.id ?? null,
    contaDestinoId: destino?.id ?? null,
    observacao: p.observacao ?? null,
    ehPagamentoFatura: lida?.ehPagamentoFatura ?? false,
    ...(p.situacao && { status: p.situacao }),
    ...(p.vencimento !== undefined && { vencimento: p.vencimento }),
    // "luz 180 vence dia 28": fica em aberto, como no site.
    ...(lida?.vencimento && !p.situacao && p.data === undefined && p.vencimento === undefined && { status: "pendente", vencimento: lida.vencimento }),
    formaPagamento: p.forma_pagamento !== undefined ? p.forma_pagamento : (lida?.formaPagamento ?? null),
  });
  if (!lido.success) throw new PedidoRecusado(lido.error.issues[0]?.message ?? "Dados inválidos.");
  const t = lido.data;
  const linha = linhaDoLancamento(t, { contaId: t.contaId, pessoaId: null, categoria: categoria?.nome ?? null });
  const linhas = linhasDoEnvio(linha, numeroDeParcelas(t, p.parcelas ?? lida?.parcelas), { envioId, hora: t.data === agora.hoje ? agora.hora : null });
  const nome = tipo === "transferencia" ? "" : (t.pessoa ?? "");
  return { linhas, pessoa: nome ? capitalizar(nome) : "", pessoaNormalizada: normalizar(nome) };
}

/** "Uber, R$ 24,50, em Transporte, ontem.": o que a Siri lê depois de lançar. */
export function dizerGravado(l: z.infer<typeof Lancamento>[], repetido: boolean, hoje: string): string {
  const [p] = l;
  if (!p) return "Nada foi lançado.";
  const valor = `${l.length > 1 ? `${l.length} parcelas de ` : ""}${formatarBRL(p.valor_centavos)}`;
  const partes = [
    p.descricao || p.pessoa?.nome,
    valor.replace(/\u00a0/g, " "),
    p.tipo === "entrada" ? "entrada" : p.categoria && `em ${p.categoria.nome}`,
    p.vencimento && p.situacao !== "pago" ? dizerVencimento(p.tipo, p.vencimento, hoje) : p.data ? dizerData(p.data, hoje) : "na espera",
  ];
  return `${repetido ? "Já estava lançado: " : ""}${partes.filter(Boolean).join(", ")}.`;
}
