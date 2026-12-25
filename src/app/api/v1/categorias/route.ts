import { rota } from "@/lib/api/v1";

export const GET = rota(async ({ contexto }) => ({ corpo: { dados: (await contexto()).categorias } }));
