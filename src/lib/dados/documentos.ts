import "server-only";
import { COLUNAS_ANEXO, paraAnexo, type LinhaAnexo } from "@/lib/anexos-banco";
import type { Documento } from "@/lib/tipos-app";
import type { Cliente } from "./sessao";
import { SELECT_TRANSACAO, type LinhaTransacao, paraVista } from "./transacoes";

export const MAX_DOCUMENTOS = 500;

const REGISTROS = ["conta", "titular", "pessoa", "empreendimento"] as const;

/** Documentos da empresa (os mais novos primeiro), cada um com o seu lançamento, e o espaço usado em bytes. */
export async function listarDocumentos(supabase: Cliente, empresaId: string): Promise<{ documentos: Documento[]; usado: number }> {
  const [{ data, error }, { data: usado }] = await Promise.all([
    supabase
      .from("anexos")
      .select(
        `${COLUNAS_ANEXO}, transacao:transacoes(${SELECT_TRANSACAO}), conta:contas(id, nome), titular:titulares(id, nome), pessoa:pessoas(id, nome), empreendimento:empreendimentos(id, nome)`,
      )
      .order("criado_em", { ascending: false })
      .order("id")
      .limit(MAX_DOCUMENTOS)
      .returns<(LinhaAnexo & { transacao: LinhaTransacao | null } & Record<(typeof REGISTROS)[number], { id: string; nome: string } | null>)[]>(),
    supabase.rpc("espaco_anexos", { p_empresa: empresaId }),
  ]);
  if (error) throw new Error("Não foi possível carregar os documentos.");
  const registro = (l: (typeof data)[number]): Documento["registro"] => {
    const tipo = REGISTROS.find((r) => l[r]);
    return tipo ? { tipo, ...l[tipo]! } : null;
  };
  return {
    documentos: data.map((l) => ({ ...paraAnexo(l), registro: registro(l), transacao: l.transacao ? paraVista(l.transacao) : null })),
    usado: Number(usado ?? 0),
  };
}
