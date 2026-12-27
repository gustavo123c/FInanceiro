import "server-only";
import { guardadoEm, type Cofrinho, type MovimentoDoCofrinho } from "@/lib/financas/cofrinhos";
import { hojeISO } from "@/lib/financas/datas";
import { type Cliente, lerPaginado, semErro } from "./sessao";

export interface CofrinhoComSaldo extends Cofrinho {
  guardado: number;
  arquivado: boolean;
}

type Linha = {
  id: string;
  nome: string;
  objetivo_centavos: number;
  inicial_centavos: number;
  prazo: string | null;
  arquivado: boolean;
  criado_em: string;
};

/** Os cofrinhos com o que já tem em cada um: a soma dos lançamentos pagos ligados a ele. */
export async function listarCofrinhos(supabase: Cliente): Promise<CofrinhoComSaldo[]> {
  const [lidos, movs] = await Promise.all([
    supabase
      .from("cofrinhos")
      .select("id, nome, objetivo_centavos, inicial_centavos, prazo, arquivado, criado_em")
      .order("criado_em")
      .order("id")
      .returns<Linha[]>(),
    lerPaginado<{ cofrinho_id: string; tipo: string; valor_centavos: number }>((de, ate) =>
      supabase
        .from("transacoes")
        .select("cofrinho_id, tipo, valor_centavos")
        .not("cofrinho_id", "is", null)
        .eq("status", "pago")
        .order("id")
        .range(de, ate)
        .returns<{ cofrinho_id: string; tipo: string; valor_centavos: number }[]>(),
    ),
  ]);
  const doCofrinho: MovimentoDoCofrinho[] = movs.map((m) => ({ cofrinhoId: m.cofrinho_id, tipo: m.tipo, valorCentavos: Number(m.valor_centavos) }));
  return (semErro(lidos, "cofrinhos").data ?? []).map((l) => {
    const c: Cofrinho = {
      id: l.id,
      nome: l.nome,
      objetivoCentavos: Number(l.objetivo_centavos),
      inicialCentavos: Number(l.inicial_centavos),
      prazo: l.prazo,
      criadoEm: hojeISO(new Date(l.criado_em)),
    };
    return { ...c, arquivado: l.arquivado, guardado: guardadoEm(c, doCofrinho) };
  });
}
