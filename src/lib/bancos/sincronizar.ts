// Traz as transações de uma conta ligada a um provedor. Serve para qualquer provedor da interface.
import type { SupabaseClient } from "@supabase/supabase-js";
import { somarDias } from "../financas/datas";
import { MAX_ITENS_EXTRATO, normalizarTransacao, type ErroLinha, type ExtratoLido } from "../financas/extrato";
import { importarNaConta, type ResultadoImportacao } from "./importar";
import { ErroProvedor, type ProvedorBancario } from "./tipos";

/** Primeira sincronização: quantos dias para trás. */
export const DIAS_NA_PRIMEIRA = 90;
/** Nas próximas, volta alguns dias: bancos lançam com atraso. O que já veio é ignorado. */
export const DIAS_DE_FOLGA = 7;
const MAX_PAGINAS = 500;

export const inicioDaBusca = (ultimoFim: string | null, hoje: string) =>
  ultimoFim ? somarDias(ultimoFim < hoje ? ultimoFim : hoje, -DIAS_DE_FOLGA) : somarDias(hoje, -DIAS_NA_PRIMEIRA);

/** Lê todas as páginas e padroniza. A linha do erro é a posição da transação na resposta do banco. */
export async function lerDoProvedor(
  provedor: ProvedorBancario,
  alvo: { externoId: string; contaId: string; contaBanco: string },
  periodo: { de: string; ate: string },
): Promise<ExtratoLido> {
  const itens: ExtratoLido["itens"] = [];
  const erros: ErroLinha[] = [];
  const cursores = new Set<string>();
  let cursor: string | null = null;
  let linha = 0;
  for (let pagina = 0; ; pagina++) {
    const r = await provedor.transacoes(alvo.externoId, alvo.contaId, { ...periodo, cursor });
    for (const bruta of r.itens) {
      linha += 1;
      const t = normalizarTransacao({ ...bruta, externoId: bruta.id });
      if (typeof t === "string") erros.push({ linha, motivo: t });
      else itens.push(t);
    }
    if (itens.length > MAX_ITENS_EXTRATO) throw new ErroProvedor("O banco enviou transações demais de uma vez. Importe um arquivo por período.");
    cursor = r.proximo;
    if (!cursor) break;
    // Um provedor que repete o cursor prenderia a sincronização para sempre.
    if (cursores.has(cursor) || pagina >= MAX_PAGINAS) throw new ErroProvedor("O banco não terminou de enviar as transações. Tente de novo.");
    cursores.add(cursor);
  }
  return { itens, erros, inicio: periodo.de, fim: periodo.ate, saldo: await provedor.saldo(alvo.externoId, alvo.contaId), contaBanco: alvo.contaBanco };
}

/** Sincroniza uma conta e guarda o resultado no histórico, dando certo ou não. */
export async function sincronizarConta(
  supabase: Pick<SupabaseClient, "rpc">,
  provedor: ProvedorBancario,
  alvo: { conexaoId: string; externoId: string; contaExterna: string; contaId: string; contaBanco: string },
  ultimoFim: string | null,
  hoje: string,
): Promise<{ ok: true; resultado: ResultadoImportacao } | { ok: false; erro: string }> {
  const iniciadaEm = new Date().toISOString();
  let erro: string;
  try {
    const lido = await lerDoProvedor(
      provedor,
      { externoId: alvo.externoId, contaId: alvo.contaExterna, contaBanco: alvo.contaBanco },
      { de: inicioDaBusca(ultimoFim, hoje), ate: hoje },
    );
    const r = await importarNaConta(supabase, {
      ...lido,
      contaId: alvo.contaId,
      conexaoId: alvo.conexaoId,
      origem: provedor.id,
      nomeArquivo: `Sincronização ${provedor.nome}`,
      iniciadaEm,
    });
    if (r.ok) return r;
    erro = r.error.code === "P0001" && r.error.message ? r.error.message : "Não foi possível gravar as transações.";
  } catch (e) {
    erro = e instanceof ErroProvedor ? e.message : "Não foi possível falar com o banco.";
  }
  await supabase.rpc("registrar_falha_sincronizacao", {
    p_conta: alvo.contaId,
    p_conexao: alvo.conexaoId,
    p_origem: provedor.id,
    p_iniciada_em: iniciadaEm,
    p_mensagem: erro,
  });
  return { ok: false, erro };
}
