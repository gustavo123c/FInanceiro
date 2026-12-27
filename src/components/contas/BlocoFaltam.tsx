"use client";

import { useState } from "react";
import { lancarDoExtrato } from "@/app/acoes-contas";
import { ValorLiquido } from "@/components/ui/Valor";
import { tipoProvavel } from "@/lib/financas/conciliacao";
import { dataCurta } from "@/lib/financas/datas";
import { categoriaSugerida } from "@/lib/financas/do-extrato";
import { descricaoLimpa } from "@/lib/financas/nome-no-banco";
import type { ItemExtrato } from "@/lib/tipos-app";
import { ItemParaLancar, type Edicao } from "./ItemParaLancar";
import { Bloco, PAGINA, plural, VerMais } from "./PecasConciliacao";
import { useApp } from "@/components/app/contexto";
import type { Rodar } from "./rodar";

const lugar = (i: ItemExtrato) => `${i.valorCentavos < 0 ? "saiu" : "entrou"} ${descricaoLimpa(i.descricao)}`;

/** O que está no banco e não está no site: a pessoa confere o tipo e a categoria e lança. */
export function BlocoFaltam({
  faltam,
  contaId,
  cartao,
  ocupado,
  rodar,
  onIgnorar,
}: {
  faltam: ItemExtrato[];
  contaId: string;
  cartao: boolean;
  ocupado: boolean;
  rodar: Rodar;
  onIgnorar: (ids: string[]) => void;
}) {
  const { dados, podeEditar, toast, cancelar } = useApp();
  const [edicoes, setEdicoes] = useState<Record<string, Partial<Edicao>>>({});
  // Várias compras no mesmo lugar: o tipo e a categoria escolhidos em uma valem para as outras em que a pessoa não mexeu.
  const [porLugar, setPorLugar] = useState<Record<string, Partial<Edicao>>>({});
  const [limite, setLimite] = useState(PAGINA);
  if (!faltam.length) return null;

  const outras = dados.contas.filter((c) => c.id !== contaId);
  const sugerida = (descricao: string) => categoriaSugerida(descricao, dados.regras, dados.categorias);
  const edicao = (i: ItemExtrato): Edicao => ({
    marcado: true,
    tipo: tipoProvavel(i.valorCentavos, i.descricao, cartao),
    descricao: descricaoLimpa(i.descricao),
    categoriaId: sugerida(i.descricao),
    outraContaId: null,
    ...porLugar[lugar(i)],
    ...edicoes[i.id],
  });
  const mudar = (i: ItemExtrato, { marcado, descricao, ...escolha }: Partial<Edicao>) => {
    const proprio = { ...(marcado !== undefined && { marcado }), ...(descricao !== undefined && { descricao }), ...escolha };
    setEdicoes((e) => ({ ...e, [i.id]: { ...e[i.id], ...proprio } }));
    if (Object.keys(escolha).length) setPorLugar((l) => ({ ...l, [lugar(i)]: { ...l[lugar(i)], ...escolha } }));
  };
  const prontos = faltam.map((i) => ({ i, e: edicao(i) })).filter(({ e }) => e.marcado && e.descricao.trim());
  const somaDosMarcados = prontos.reduce((s, { i, e }) => (e.tipo === "transferencia" ? s : s + i.valorCentavos), 0);

  const lancar = (lista: typeof prontos) =>
    rodar(
      () =>
        lancarDoExtrato(
          lista.map(({ i, e }) => ({
            itemId: i.id,
            tipo: e.tipo,
            descricao: e.descricao.trim(),
            categoriaId: e.tipo === "saida" ? e.categoriaId : null,
            sugeridaId: sugerida(i.descricao),
            outraContaId: e.tipo === "transferencia" ? e.outraContaId : null,
          })),
        ),
      ({ ids }) =>
        toast({
          mensagem: plural(ids.length, "lançamento criado", "lançamentos criados"),
          acao: { rotulo: "Desfazer", executar: () => cancelar(ids) },
        }),
    );

  return (
    <Bloco
      titulo="Falta lançar"
      descricao="Está no banco e não está no site. Confira o tipo e a categoria antes de lançar."
      acao={
        podeEditar && (
          <div className="flex gap-2">
            {prontos.length > 1 && (
              <button type="button" className="btn btn-fantasma btn-sm" disabled={ocupado} onClick={() => onIgnorar(prontos.map(({ i }) => i.id))}>
                Ignorar {prontos.length}
              </button>
            )}
            <button type="button" className="btn btn-primario btn-sm" disabled={ocupado || !prontos.length} onClick={() => lancar(prontos)}>
              {ocupado ? "Salvando…" : `Lançar ${prontos.length}`}
            </button>
          </div>
        )
      }
    >
      {podeEditar && (
        <label className="border-borda flex min-h-11 items-center gap-3 border-b text-[13px]">
          <input
            type="checkbox"
            className="size-5 accent-[var(--marca)]"
            checked={faltam.every((i) => edicao(i).marcado)}
            onChange={(ev) => {
              const marcado = ev.target.checked;
              setEdicoes((e) => ({ ...e, ...Object.fromEntries(faltam.map((i) => [i.id, { ...e[i.id], marcado }])) }));
            }}
          />
          <span className="min-w-0 flex-1">Marcar todos ({faltam.length})</span>
          {/* Lançar muda os totais do mês: melhor ver quanto antes de tocar no botão. */}
          {somaDosMarcados !== 0 && (
            <span className="text-texto-2 shrink-0">
              Marcados: <ValorLiquido centavos={somaDosMarcados} className="font-medium" />
            </span>
          )}
        </label>
      )}
      <ul className="divide-borda divide-y">
        {faltam.slice(0, limite).map((i) => {
          const e = edicao(i);
          if (!podeEditar)
            return (
              <li key={i.id} className="flex items-baseline gap-3 py-3 text-[14px]">
                <span className="text-texto-2 shrink-0 text-[12.5px]">{dataCurta(i.data)}</span>
                <span className="min-w-0 flex-1 truncate">{descricaoLimpa(i.descricao)}</span>
                <ValorLiquido centavos={i.valorCentavos} className="font-medium" />
              </li>
            );
          return (
            <ItemParaLancar
              key={i.id}
              item={i}
              edicao={e}
              categorias={dados.categorias}
              outrasContas={outras}
              ocupado={ocupado}
              onMudar={(p) => mudar(i, p)}
              onIgnorar={() => onIgnorar([i.id])}
            />
          );
        })}
      </ul>
      <VerMais total={faltam.length} limite={limite} onMais={() => setLimite((n) => n + PAGINA)} />
    </Bloco>
  );
}
