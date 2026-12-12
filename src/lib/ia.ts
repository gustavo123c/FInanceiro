import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { ComprovanteLido } from "@/lib/financas/comprovante";

/**
 * Recursos com IA (Claude): ler foto/PDF de comprovante e responder perguntas abertas.
 * Opcional: só funciona com ANTHROPIC_API_KEY configurada no servidor (Vercel › Environment Variables).
 */
export function iaDisponivel() {
  return !!process.env.ANTHROPIC_API_KEY;
}

const MODELO = "claude-opus-5-5";
let cliente: Anthropic | null = null;
const claude = () => (cliente ??= new Anthropic());

const Comprovante = z.object({
  eh_comprovante: z.boolean(),
  tipo: z.enum(["entrada", "saida"]),
  valor_centavos: z.number().int().nullable(),
  data: z.string().nullable(),
  descricao: z.string(),
  pessoa: z.string().nullable(),
});

function textoDa(resposta: { content: { type: string }[] }) {
  return resposta.content
    .filter((b): b is { type: "text"; text: string } => b.type === "text")
    .map((b) => b.text)
    .join("");
}

export async function lerComprovanteComIA(arquivo: { dados: Buffer; tipo: string }, hoje: string): Promise<ComprovanteLido | null> {
  if (!iaDisponivel()) return null;
  const base64 = arquivo.dados.toString("base64");
  const midia =
    arquivo.tipo === "application/pdf"
      ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: base64 } }
      : {
          type: "image" as const,
          source: {
            type: "base64" as const,
            media_type: (["image/png", "image/gif", "image/webp"].includes(arquivo.tipo) ? arquivo.tipo : "image/jpeg") as "image/jpeg",
            data: base64,
          },
        };
  try {
    const r = await claude().beta.messages.create({
      model: MODELO,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: zodOutputFormat(Comprovante) },
      messages: [
        {
          role: "user",
          content: [
            midia,
            {
              type: "text",
              text:
                `Este arquivo deve ser um comprovante de banco brasileiro (Pix, transferência, boleto, cartão). Hoje é ${hoje}.\n` +
                'Extraia: tipo ("saida" se a pessoa pagou/enviou, "entrada" se recebeu), valor em centavos, data (AAAA-MM-DD, ou null), ' +
                "pessoa (nome de quem recebeu, se foi enviado; de quem pagou, se foi recebido; null se não houver) e uma descrição curta em português " +
                '(o nome do estabelecimento ou da pessoa, ex.: "Mercado Bom Preço"). Se não for um comprovante, eh_comprovante = false.',
            },
          ],
        },
      ],
    });
    if (r.stop_reason === "refusal") return null;
    const c = Comprovante.parse(JSON.parse(textoDa(r)));
    if (!c.eh_comprovante) return null;
    const data = c.data && /^\d{4}-\d{2}-\d{2}$/.test(c.data) && c.data <= hoje ? c.data : hoje;
    return {
      tipo: c.tipo,
      valorCentavos: c.valor_centavos && c.valor_centavos > 0 ? c.valor_centavos : null,
      data,
      descricao: c.descricao.trim() || "Comprovante",
      pessoa: c.pessoa?.trim() || null,
    };
  } catch (e) {
    console.error("Falha ao ler comprovante com IA", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return null;
  }
}

/** Resposta curta em português a partir de um resumo dos lançamentos (texto compacto montado no servidor). */
export async function responderComIA(pergunta: string, contexto: string, hoje: string): Promise<string | null> {
  if (!iaDisponivel()) return null;
  try {
    const r = await claude().beta.messages.create({
      model: MODELO,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [
        {
          type: "text",
          text:
            "Você é o assistente do Saldo, um app brasileiro de controle de gastos. Responda em português do Brasil, em no máximo 4 frases curtas, " +
            "usando só os dados fornecidos. Valores em R$ no formato brasileiro (R$ 1.234,56). Se os dados não bastarem, diga o que falta. " +
            "Não dê recomendação de investimento específica.",
        },
      ],
      messages: [{ role: "user", content: `Hoje é ${hoje}.\n\nDados:\n${contexto}\n\nPergunta: ${pergunta}` }],
    });
    if (r.stop_reason === "refusal") return null;
    return textoDa(r).trim() || null;
  } catch (e) {
    console.error("Falha ao responder com IA", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    return null;
  }
}
