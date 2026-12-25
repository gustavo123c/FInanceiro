import type { z } from "zod";
import { codigoDeEnvio } from "@/lib/api/chave";
import { Filtro, type Lancamento, NovoLancamento, fazerCursor, lerCursor } from "@/lib/api/contrato";
import { dizerGravado, montarPedido } from "@/lib/api/lancar";
import { Recusa, lerCorpo, rota } from "@/lib/api/v1";
import { horaAgora } from "@/lib/acoes-comum";

type L = z.infer<typeof Lancamento>;

export const GET = rota(async ({ req, banco }) => {
  const { cursor, limite, ...filtro } = Filtro.parse(Object.fromEntries(req.nextUrl.searchParams));
  const depois = cursor ? lerCursor(cursor) : {};
  if (!depois) throw new Recusa(422, "cursor: use o proximo_cursor da página anterior.");
  // Um a mais só para saber se existe outra página.
  const lista = await banco<L[]>("api_lancamentos", { p_filtro: { ...filtro, ...depois, limite: limite + 1 } });
  const dados = lista.slice(0, limite);
  const tem_mais = lista.length > limite;
  return { corpo: { dados, tem_mais, proximo_cursor: tem_mais ? fazerCursor(dados.at(-1)!) : null } };
});

export const POST = rota(async ({ req, hoje, banco, contexto }) => {
  const envio = req.headers.get("idempotency-key")?.trim();
  if (envio && envio.length > 200) throw new Recusa(422, "Idempotency-Key: no máximo 200 letras.");
  const pedido = await lerCorpo(req, NovoLancamento);
  const { linhas, pessoa, pessoaNormalizada } = montarPedido(pedido, await contexto(), { hoje, hora: horaAgora() }, envio ? codigoDeEnvio(envio) : null);
  const r = await banco<{ repetido: boolean; lancamentos: L[] }>("api_lancar", {
    p_linhas: linhas,
    p_pessoa: pessoa,
    p_pessoa_normalizada: pessoaNormalizada,
    p_permitir_igual: pedido.permitir_igual ?? false,
  });
  return { corpo: { repetido: r.repetido, mensagem: dizerGravado(r.lancamentos, r.repetido, hoje), dados: r.lancamentos }, status: r.repetido ? 200 : 201 };
});
