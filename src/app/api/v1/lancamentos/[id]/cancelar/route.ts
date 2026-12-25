import { existe, idDaRota, rota } from "@/lib/api/v1";

/** Nada é apagado: o lançamento sai dos totais e continua no histórico, e dá para reabrir pelo site. */
export const POST = rota<{ id: string }>(async ({ params, banco }) => ({ corpo: existe(await banco("api_cancelar", { p_id: idDaRota(params.id) })) }));
