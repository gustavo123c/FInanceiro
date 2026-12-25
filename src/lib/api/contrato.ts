// O contrato da API v1: o que entra e o que sai. A documentação (openapi.json) nasce daqui.
// Dentro da v1 só se acrescenta: campo novo pode, mudar ou tirar não.
import { z } from "zod";
import { MAX_PARCELAS } from "../financas/parcelas";
import { FORMAS, SITUACOES, TIPOS, VALOR_MAXIMO, dataISO } from "../lancamentos/regras";

const id = z.uuid();
const referencia = z.object({ id, nome: z.string() }).nullable();
const centavos = z.number().int().meta({ description: "Dinheiro sempre em centavos: R$ 24,50 é 2450.", example: 2450 });
const nomeOuId = z.string().trim().min(1).max(60);

export const Lancamento = z
  .object({
    id,
    tipo: z.enum(TIPOS),
    valor_centavos: centavos,
    data: dataISO.nullable().meta({ description: "null: na espera, fora dos totais." }),
    vencimento: dataISO.nullable(),
    descricao: z.string(),
    situacao: z.enum(SITUACOES),
    forma_pagamento: z.enum(FORMAS).nullable(),
    observacao: z.string().nullable(),
    pagamento_de_fatura: z.boolean(),
    reembolso_de_id: id.nullable(),
    categoria: referencia,
    conta: referencia,
    conta_destino: referencia,
    pessoa: referencia,
    criado_em: z.string(),
  })
  .meta({ id: "Lancamento" });

export const NovoLancamento = z
  .strictObject({
    texto: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .meta({ description: "Escreva como no site: valor, descrição, data e parcelas saem da frase.", example: "uber 24,50 ontem" }),
    tipo: z.enum(TIPOS).optional().meta({ description: "Padrão: saida, ou o que a frase disser." }),
    valor_centavos: centavos.positive().max(VALOR_MAXIMO).optional(),
    data: dataISO.nullable().optional().meta({ description: "Padrão: hoje. null deixa na espera." }),
    vencimento: dataISO.nullable().optional(),
    descricao: z.string().trim().max(120).optional(),
    categoria: nomeOuId.nullable().optional().meta({ description: "Nome ou id. Sem ela, o site sugere pela descrição." }),
    conta: nomeOuId.optional().meta({ description: "Nome ou id. Padrão: a conta mais antiga em uso." }),
    conta_destino: nomeOuId.optional().meta({ description: "Só em transferências." }),
    pessoa: z.string().trim().max(60).nullable().optional(),
    forma_pagamento: z.enum(FORMAS).nullable().optional(),
    situacao: z.enum(["pendente", "em_revisao", "aprovado", "pago"]).optional().meta({ description: "Padrão: pago." }),
    observacao: z.string().trim().max(500).nullable().optional(),
    parcelas: z.number().int().min(1).max(MAX_PARCELAS).optional().meta({ description: "Só em gastos com data: um lançamento por mês." }),
    permitir_igual: z.boolean().optional().meta({ description: "Grava mesmo se já existir um igual (data, valor, descrição e conta)." }),
  })
  .refine((x) => x.texto !== undefined || x.valor_centavos !== undefined, { message: "Envie texto ou valor_centavos." })
  .meta({ id: "NovoLancamento" });

export const Filtro = z.object({
  de: dataISO.optional().meta({ description: "Primeiro dia, inclusive." }),
  ate: dataISO.optional().meta({ description: "Último dia, inclusive." }),
  tipo: z.enum(TIPOS).optional(),
  situacao: z.enum(SITUACOES).optional().meta({ description: "Sem ela, vêm todos menos os cancelados." }),
  categoria_id: id.optional(),
  conta_id: id.optional(),
  limite: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().max(200).optional().meta({ description: "O proximo_cursor da página anterior." }),
});

export const Pagina = z
  .object({ dados: z.array(Lancamento), tem_mais: z.boolean(), proximo_cursor: z.string().nullable() })
  .meta({ id: "PaginaDeLancamentos" });

export const Gravado = z
  .object({
    repetido: z.boolean().meta({ description: "true: este envio já tinha sido gravado e nada foi criado agora." }),
    mensagem: z.string().meta({ description: "Frase pronta para mostrar ou falar.", example: "Uber, R$ 24,50, em Transporte, ontem." }),
    dados: z.array(Lancamento),
  })
  .meta({ id: "Gravado" });

export const Conta = z.object({ id, nome: z.string(), tipo: z.string(), saldo_centavos: centavos }).meta({ id: "Conta" });
export const Categoria = z.object({ id, nome: z.string() }).meta({ id: "Categoria" });

export const Resumo = z
  .object({
    mes: z.string(),
    entradas_centavos: centavos,
    gastos_centavos: centavos,
    investido_centavos: centavos,
    sobrou_centavos: centavos,
    por_categoria: z.array(z.object({ categoria: z.string(), total_centavos: centavos })),
  })
  .meta({ id: "Resumo" });

export const Eu = z
  .object({
    empresa: z.object({ id, nome: z.string() }),
    chave: z.object({ nome: z.string(), pode_lancar: z.boolean(), expira_em: z.string() }),
  })
  .meta({ id: "Eu" });

export const Erro = z
  .object({ erro: z.object({ codigo: z.string(), mensagem: z.string() }), mensagem: z.string().meta({ description: "A mesma frase de erro.mensagem." }) })
  .meta({ id: "Erro" });

/** O cursor é opaco para quem usa: data e id do último item da página. */
export const fazerCursor = (l: { data: string | null; id: string }) => Buffer.from(`${l.data ?? ""}|${l.id}`).toString("base64url");

export function lerCursor(cursor: string): { cursor_data: string | null; cursor_id: string } | null {
  const [data, chave] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const e = z.object({ data: z.union([z.literal(""), dataISO]), chave: id }).safeParse({ data, chave });
  return e.success ? { cursor_data: e.data.data || null, cursor_id: e.data.chave } : null;
}
