// O que as ações de lançamento dividem entre si: formatos aceitos, tipos e a atualização das telas.
import "server-only";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "@/lib/supabase/server";
import { FUSO } from "@/lib/financas/datas";

export { type DadosLancamento, dataISO, esquemaLancamento, uuid } from "@/lib/lancamentos/regras";

export type Cliente = NonNullable<Awaited<ReturnType<typeof usuarioAtual>>>["supabase"];

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string } | { ok: false; duplicata: string };

export function revalidar() {
  revalidatePath("/", "layout");
}

export function horaAgora(): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}
