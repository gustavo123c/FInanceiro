// Porta única de entrada das transações do banco: arquivo OFX, CSV ou provedor. Só no servidor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { baseDoItem, type ErroLinha, type ExtratoLido } from "../financas/extrato";

export interface ResultadoImportacao {
  importadas: number;
  ignoradas: number;
  comErro: number;
  /** O extrato que guarda os itens novos */
  extrato: string;
}

/** Quantos erros ficam detalhados no histórico. O total vai sempre. */
const MAX_ERROS_GUARDADOS = 200;

export async function importarNaConta(
  supabase: Pick<SupabaseClient, "rpc">,
  e: Omit<ExtratoLido, "erros"> & { contaId: string; origem: string; conexaoId?: string; nomeArquivo: string; iniciadaEm: string; erros: ErroLinha[] },
): Promise<{ ok: true; resultado: ResultadoImportacao } | { ok: false; error: { code?: string; message?: string }; resultado?: undefined }> {
  const { data, error } = await supabase.rpc("importar_extrato", {
    p: {
      conta_id: e.contaId,
      origem: e.origem,
      conexao_id: e.conexaoId ?? null,
      iniciada_em: e.iniciadaEm,
      nome_arquivo: e.nomeArquivo,
      conta_banco: e.contaBanco,
      inicio: e.inicio,
      fim: e.fim,
      saldo_centavos: e.saldo?.centavos ?? null,
      saldo_data: e.saldo?.data ?? null,
      itens: e.itens.map((i) => ({ data: i.data, valor: i.valorCentavos, descricao: i.descricao, base: baseDoItem(i), externo_id: i.externoId ?? null })),
      erros: e.erros.slice(0, MAX_ERROS_GUARDADOS),
      com_erro: e.erros.length,
    },
  });
  if (error) return { ok: false, error };
  const r = data as { extrato: string; importadas: number; ignoradas: number; com_erro: number };
  return { ok: true, resultado: { importadas: r.importadas, ignoradas: r.ignoradas, comErro: r.com_erro, extrato: r.extrato } };
}
