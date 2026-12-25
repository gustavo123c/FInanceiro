// Como um lançamento vira linha do banco. Só regras, sem banco nem tela: o site e a API usam as mesmas.
import { z } from "zod";
import { formatarBRL } from "../financas/dinheiro";
import { MAX_PARCELAS, parcelar } from "../financas/parcelas";
import { capitalizar, chaveDuplicata, normalizar } from "../financas/texto";
import type { TipoPessoa } from "../tipos-app";

export const VALOR_MAXIMO = 100_000_000_00;
export const uuid = z.uuid();
export const dataISO = z.iso.date("data inválida");
export const TIPOS = ["entrada", "saida", "investimento", "transferencia"] as const;
export const SITUACOES = ["pendente", "em_revisao", "aprovado", "pago", "cancelado"] as const;
export const FORMAS = ["pix", "debito", "credito", "dinheiro", "boleto", "outro"] as const;

export const esquemaLancamento = z.object({
  tipo: z.enum(TIPOS),
  valorCentavos: z.number().int().positive("Informe um valor maior que zero").max(VALOR_MAXIMO, "Valor alto demais"),
  data: dataISO.nullable(),
  descricao: z.string().trim().max(120),
  categoriaId: uuid.nullable(),
  pessoa: z.string().trim().max(60).nullable(),
  contaId: uuid.nullable(),
  contaDestinoId: uuid.nullable(),
  observacao: z.string().trim().max(500).nullable(),
  ehPagamentoFatura: z.boolean(),
  // Fluxo de equipe (opcionais: quem não envia mantém o valor atual)
  status: z.enum(SITUACOES).optional(),
  prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
  responsavelId: uuid.nullable().optional(),
  vencimento: dataISO.nullable().optional(),
  centroCustoId: uuid.nullable().optional(),
  empreendimentoId: uuid.nullable().optional(),
  conferido: z.boolean().optional(),
  formaPagamento: z.enum(FORMAS).nullable().optional(),
});

export type DadosLancamento = z.infer<typeof esquemaLancamento>;

/** Só entradas e saídas têm categoria. */
export const temCategoria = (tipo: DadosLancamento["tipo"]) => tipo === "saida" || tipo === "entrada";

/** Descrição padrão quando ninguém escreve nenhuma. */
export function descricaoFinal(t: DadosLancamento, categoria: string | null): string {
  if (t.descricao) return t.descricao;
  if (t.pessoa) return capitalizar(t.pessoa);
  if (t.tipo === "investimento") return "Investimento";
  if (t.tipo === "transferencia") return "Transferência entre contas";
  return categoria ?? (t.tipo === "entrada" ? "Entrada" : "Gasto");
}

/** Quem aparece numa conta com vencimento é fornecedor ou cliente; nos outros lançamentos, não dá para saber. */
export function tipoDaPessoa(t: Pick<DadosLancamento, "tipo" | "vencimento">): TipoPessoa {
  if (!t.vencimento) return "outro";
  return t.tipo === "saida" ? "fornecedor" : t.tipo === "entrada" ? "cliente" : "outro";
}

/** A linha pronta para gravar. Quem chama já descobriu a conta, a pessoa e o nome da categoria. */
export function linhaDoLancamento(
  t: DadosLancamento,
  { contaId, pessoaId, categoria }: { contaId: string | null; pessoaId: string | null; categoria: string | null },
) {
  const comCategoria = temCategoria(t.tipo);
  const descricao = descricaoFinal(t, comCategoria ? categoria : null);
  return {
    tipo: t.tipo,
    valor_centavos: t.valorCentavos,
    data: t.data,
    descricao,
    descricao_normalizada: normalizar(descricao),
    conta_id: contaId,
    conta_destino_id: t.tipo === "transferencia" ? t.contaDestinoId : null,
    categoria_id: comCategoria ? t.categoriaId : null,
    pessoa_id: t.tipo === "transferencia" ? null : pessoaId,
    observacao: t.observacao || null,
    eh_pagamento_fatura: t.tipo === "saida" && t.ehPagamentoFatura,
    chave_dedup: chaveDuplicata({ data: t.data, valorCentavos: t.valorCentavos, descricao, contaId }),
    ...(t.status !== undefined && { status: t.status }),
    ...(t.prioridade !== undefined && { prioridade: t.prioridade }),
    ...(t.responsavelId !== undefined && { responsavel_id: t.responsavelId }),
    ...(t.vencimento !== undefined && { vencimento: t.vencimento }),
    ...(t.centroCustoId !== undefined && { centro_custo_id: t.centroCustoId }),
    ...(t.empreendimentoId !== undefined && { empreendimento_id: t.empreendimentoId }),
    ...(t.conferido !== undefined && { conferido: t.conferido }),
    ...(t.formaPagamento !== undefined && { forma_pagamento: t.tipo === "transferencia" ? null : t.formaPagamento }),
  };
}

export type LinhaNova = ReturnType<typeof linhaDoLancamento>;

/** Só gasto com data se divide em parcelas. */
export function numeroDeParcelas(t: Pick<DadosLancamento, "tipo" | "data">, pedidas: number | undefined): number {
  return t.tipo === "saida" && t.data && Number.isInteger(pedidas) && pedidas! > 1 ? Math.min(MAX_PARCELAS, pedidas!) : 1;
}

/**
 * As linhas de um "Salvar", todas gravadas juntas: uma só ou uma por parcela ("Celular (1/10)", "Celular (2/10)"…).
 * A primeira leva a hora e o código do envio, que protege todas de entrar duas vezes.
 */
export function linhasDoEnvio(linha: LinhaNova, n: number, { envioId, hora }: { envioId: string | null; hora: string | null }) {
  if (n <= 1 || !linha.data) return [{ ...linha, hora, envio_id: envioId }];
  const nota = `Compra parcelada: ${formatarBRL(linha.valor_centavos)} em ${n}×`;
  return parcelar(linha.valor_centavos, n, linha.data).map((p) => ({
    ...linha,
    valor_centavos: p.valorCentavos,
    data: p.data,
    // Cada parcela vence no seu mês.
    vencimento: linha.vencimento ? p.data : null,
    descricao: `${linha.descricao} (${p.numero}/${n})`,
    observacao: linha.observacao ? `${linha.observacao} · ${nota}` : nota,
    chave_dedup: `${linha.chave_dedup}|parcela|${p.numero}/${n}`,
    hora: p.numero === 1 ? hora : null,
    envio_id: p.numero === 1 ? envioId : null,
  }));
}
