import { rota } from "@/lib/api/v1";

export const GET = rota(async ({ contexto }) => {
  const { empresa, chave } = await contexto();
  return { corpo: { empresa, chave } };
});
