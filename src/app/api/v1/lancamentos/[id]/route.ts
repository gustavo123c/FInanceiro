import { existe, idDaRota, rota } from "@/lib/api/v1";

export const GET = rota<{ id: string }>(async ({ params, banco }) => ({ corpo: existe(await banco("api_lancamento", { p_id: idDaRota(params.id) })) }));
