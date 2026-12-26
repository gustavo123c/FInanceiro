// Os gastos novos que chegam do banco viram lançamento sozinhos, se a conexão estiver com isso ligado. Só no servidor.
import { randomUUID } from "node:crypto";
import type { Cliente } from "@/lib/acoes-comum";
import { listarCategorias, listarRegras } from "@/lib/dados/cadastros";
import { lerPaginado } from "@/lib/dados/paginas";
import { comNomesDasCategorias } from "@/lib/financas/categorias";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import { categoriaSugerida, lancaveis, linhaDoExtrato, type Parecido } from "@/lib/financas/do-extrato";

/** O que uma chamada ao banco de dados aceita de uma vez. */
const LOTE = 100;

type LinhaItem = { id: string; conta_id: string; data: string; valor_centavos: number; descricao: string };

/** Lançamentos e contas fixas com esses valores, em qualquer conta: a pessoa pode ter anotado noutra. */
async function parecidosNoSaldo(supabase: Cliente, valores: number[]): Promise<Parecido[]> {
  type Linha = { data: string | null; vencimento: string | null; valor_centavos: number; extrato_itens: { id: string }[] };
  const achados: Parecido[] = [];
  for (let n = 0; n < valores.length; n += LOTE) {
    const lote = valores.slice(n, n + LOTE);
    const [lancados, fixas] = await Promise.all([
      lerPaginado<Linha>((a, b) =>
        supabase
          .from("transacoes")
          .select("data, vencimento, valor_centavos, extrato_itens(id)")
          .in("valor_centavos", lote)
          .neq("tipo", "entrada")
          .neq("status", "cancelado")
          .order("id")
          .range(a, b)
          .returns<Linha[]>(),
      ),
      supabase.from("recorrencias").select("valor_centavos, proxima_data").eq("ativa", true).neq("tipo", "entrada").in("valor_centavos", lote),
    ]);
    if (fixas.error) throw new Error(fixas.error.code);
    for (const t of lancados)
      achados.push({
        valorCentavos: Number(t.valor_centavos),
        datas: [t.data, t.vencimento].filter((d): d is string => !!d),
        ligado: t.extrato_itens.length > 0,
      });
    for (const f of fixas.data) achados.push({ valorCentavos: Number(f.valor_centavos), datas: [f.proxima_data], ligado: false });
  }
  return achados;
}

/** Lança o que chegou neste extrato e não deixa dúvida. Devolve quantos; o resto continua esperando na Conciliação. */
export async function lancarNovos(supabase: Cliente, extratoId: string, desde: string): Promise<number> {
  const linhas = await lerPaginado<LinhaItem>((a, b) =>
    supabase
      .from("extrato_itens")
      .select("id, conta_id, data, valor_centavos, descricao")
      .eq("extrato_id", extratoId)
      .is("transacao_id", null)
      .eq("ignorado", false)
      .eq("cancelado", false)
      .lt("valor_centavos", 0)
      .gte("data", desde)
      .order("id")
      .range(a, b)
      .returns<LinhaItem[]>(),
  );
  if (!linhas.length) return 0;
  const itens = linhas.map((l) => ({ id: l.id, contaId: l.conta_id, data: l.data, valorCentavos: Number(l.valor_centavos), descricao: l.descricao }));
  const [parecidos, regras, categorias, pessoas, titulares] = await Promise.all([
    parecidosNoSaldo(supabase, [...new Set(itens.map((i) => -i.valorCentavos))]),
    listarRegras(supabase),
    listarCategorias(supabase),
    supabase.from("usuarios").select("nome"),
    supabase.from("titulares").select("nome"),
  ]);
  if (pessoas.error || titulares.error) throw new Error((pessoas.error ?? titulares.error)!.code);
  const nomes = [...pessoas.data, ...titulares.data].map((p) => p.nome as string);
  const todas = comNomesDasCategorias(
    regras,
    categorias.map((c) => c.nome),
  );
  const prontos = lancaveis(itens, desde, parecidos, nomes);
  let feitos = 0;
  for (let n = 0; n < prontos.length; n += LOTE) {
    const lote = prontos.slice(n, n + LOTE).map((i) => ({
      item: i.id,
      linha: linhaDoExtrato(randomUUID(), i, {
        tipo: "saida",
        descricao: descricaoLimpa(i.descricao),
        categoriaId: categoriaSugerida(i.descricao, todas, categorias),
        outraContaId: null,
      }),
    }));
    const { error } = await supabase.rpc("lancar_do_extrato", {
      p_linhas: lote.map((l) => l.linha),
      p_pares: lote.map((l) => ({ item: l.item, transacao: l.linha.id })),
    });
    if (error) throw new Error(error.code);
    feitos += lote.length;
  }
  return feitos;
}
