// O que as ações de lançamento dividem entre si: formatos aceitos, tipos e a atualização das telas.
import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { usuarioAtual } from "@/lib/supabase/server";
import { FUSO } from "@/lib/financas/datas";

export const uuid = z.uuid();

export const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data inválida");

export type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

export const esquemaLancamento = z.object({
  tipo: z.enum(["entrada", "saida", "investimento", "transferencia"]),
  valorCentavos: z.number().int().positive("Informe um valor maior que zero").max(100_000_000_00, "Valor alto demais"),
  data: dataISO.nullable(),
  descricao: z.string().trim().max(120),
  categoriaId: uuid.nullable(),
  pessoa: z.string().trim().max(60).nullable(),
  contaId: uuid.nullable(),
  contaDestinoId: uuid.nullable(),
  observacao: z.string().trim().max(500).nullable(),
  ehPagamentoFatura: z.boolean(),
  // Fluxo de equipe (opcionais: quem não envia mantém o valor atual)
  status: z.enum(["pendente", "em_revisao", "aprovado", "pago", "cancelado"]).optional(),
  prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
  responsavelId: uuid.nullable().optional(),
  vencimento: dataISO.nullable().optional(),
  centroCustoId: uuid.nullable().optional(),
  empreendimentoId: uuid.nullable().optional(),
  conferido: z.boolean().optional(),
  formaPagamento: z.enum(["pix", "debito", "credito", "dinheiro", "boleto", "outro"]).nullable().optional(),
});

export type DadosLancamento = z.infer<typeof esquemaLancamento>;

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string } | { ok: false; duplicata: string };

export function revalidar() {
  revalidatePath("/", "layout");
}

export function horaAgora(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}
