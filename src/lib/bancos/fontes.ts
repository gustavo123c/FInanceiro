// A mesma conta pode receber arquivos (OFX, CSV) e a sincronização. Cada fonte dá seus códigos e escreve a descrição
// do seu jeito, então o banco de dados não vê que são a mesma transação: aqui se compara por dia e valor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { lerPaginado } from "../dados/paginas";
import { baseDoItem, type TransacaoExtrato } from "../financas/extrato";

export interface ItemNaConta extends TransacaoExtrato {
  /** Veio pelo outro caminho (arquivo, se agora é sincronização; sincronização, se agora é arquivo) */
  deOutraFonte: boolean;
}

const deArquivo = (origem: string) => origem === "ofx" || origem === "csv";

/** Tira os itens que já entraram pela outra fonte: um para cada um, então duas compras iguais continuam duas. */
export function semOsDeOutraFonte(itens: TransacaoExtrato[], existentes: ItemNaConta[]): TransacaoExtrato[] {
  const chegando = new Set(itens.map((i) => i.externoId));
  // Um item de arquivo que já recebeu este código não precisa de par.
  const outros = existentes.filter((e) => e.deOutraFonte && !(e.externoId && chegando.has(e.externoId)));
  if (!outros.length) return itens;
  // O que já é conhecido segue adiante sem gastar um par: o banco de dados o reconhece e ignora.
  const codigos = new Set<string>();
  const bases = new Map<string, number>();
  for (const e of existentes) {
    if (e.externoId) codigos.add(e.externoId);
    else if (!e.deOutraFonte) bases.set(baseDoItem(e), (bases.get(baseDoItem(e)) ?? 0) + 1);
  }
  const fora = new Set<TransacaoExtrato>();
  const novos = itens.filter((i) => {
    if (i.externoId && codigos.has(i.externoId)) return false;
    const n = bases.get(baseDoItem(i)) ?? 0;
    if (n) bases.set(baseDoItem(i), n - 1);
    return !n;
  });
  // Primeiro os de descrição igual; depois, só dia e valor.
  for (const chave of [baseDoItem, (i: TransacaoExtrato) => `${i.data}|${i.valorCentavos}`]) {
    const livres = new Map<string, ItemNaConta[]>();
    for (const o of outros) livres.set(chave(o), [...(livres.get(chave(o)) ?? []), o]);
    for (const i of novos) {
      const par = fora.has(i) ? undefined : livres.get(chave(i))?.pop();
      if (!par) continue;
      fora.add(i);
      outros.splice(outros.indexOf(par), 1);
    }
  }
  return itens.filter((i) => !fora.has(i));
}

/** Itens de extrato que a conta já tem no período. origem é a de quem está entrando agora. */
export async function itensNaConta(supabase: SupabaseClient, contaId: string, origem: string, de: string, ate: string): Promise<ItemNaConta[]> {
  type Linha = { data: string; valor_centavos: number; descricao: string; externo_id: string | null; extrato: { origem: string } };
  const linhas = await lerPaginado<Linha>((a, b) =>
    supabase
      .from("extrato_itens")
      .select("data, valor_centavos, descricao, externo_id, extrato:extratos!inner(origem)")
      .eq("conta_id", contaId)
      .eq("cancelado", false)
      .gte("data", de)
      .lte("data", ate)
      .order("id")
      .range(a, b)
      .returns<Linha[]>(),
  );
  return linhas.map((l) => ({
    data: l.data,
    valorCentavos: Number(l.valor_centavos),
    descricao: l.descricao,
    ...(l.externo_id && { externoId: l.externo_id }),
    deOutraFonte: deArquivo(l.extrato.origem) !== deArquivo(origem),
  }));
}
