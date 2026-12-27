import type { DadosConciliacao } from "@/lib/dados";
import { efeitoNaConta, efeitoNoPar, sugerirPares, type Par } from "@/lib/financas/conciliacao";
import type { ItemExtrato, TransacaoVista } from "@/lib/tipos-app";

export type ParNaTela = { par: Par; item: ItemExtrato; lancamento: TransacaoVista };

/** Separa o que chegou do banco: já lançado, a lançar e de antes do primeiro lançamento. E o que só existe no site. */
export function separar(
  {
    conta,
    extratos,
    pendentes,
    candidatos,
    negados: recusados,
    desde,
  }: Pick<DadosConciliacao, "conta" | "extratos" | "pendentes" | "candidatos" | "negados" | "desde">,
  comAntigos: boolean,
) {
  const porId = new Map(candidatos.map((t) => [t.id, t]));
  const pares = sugerirPares(
    pendentes,
    candidatos.map((t) => ({ ...t, efeito: efeitoNoPar(t, conta.id) })),
    new Set(recusados),
  );
  const itemPorId = new Map(pendentes.map((i) => [i.id, i]));
  // Na tela, a mesma ordem do extrato (mais recentes primeiro).
  const ordem = new Map(pendentes.map((i, k) => [i.id, k]));
  const paresNaTela = pares
    .map((par) => ({ par, item: itemPorId.get(par.item)!, lancamento: porId.get(par.transacao)! }))
    .sort((a, b) => ordem.get(a.par.item)! - ordem.get(b.par.item)!);
  const comPar = new Set(pares.map((p) => p.item));
  const usados = new Set(pares.map((p) => p.transacao));
  const semPar = pendentes.filter((i) => !comPar.has(i.id));
  // Fora da lista, para "Lançar todos" não trazer sem querer semanas que a pessoa nunca anotou.
  const antigos = comAntigos || !desde ? [] : semPar.filter((i) => i.data < desde);
  const faltam = antigos.length ? semPar.filter((i) => i.data >= desde!) : semPar;
  const recusadas = recusados.flatMap((par) => {
    const [item, transacao] = par.split("|");
    const i = itemPorId.get(item);
    const t = porId.get(transacao);
    return i && t ? [{ i, t }] : [];
  });
  const ultimo = extratos[0];
  const inicioConta = conta.saldoInicial.data ?? "";
  const sobram = candidatos.filter(
    (t) =>
      ultimo &&
      t.status === "pago" &&
      t.data &&
      t.data >= ultimo.inicio &&
      t.data <= ultimo.fim &&
      t.data >= inicioConta &&
      !usados.has(t.id) &&
      efeitoNaConta(t, conta.id),
  );

  return { pares: paresNaTela, antigos, faltam, recusadas, sobram };
}
