import Link from "next/link";
import { FiltroRecorte } from "@/components/app/FiltroRecorte";
import { Recolher } from "@/components/ui/Recolher";
import { PERIODOS, deslocarMes, rotuloMes } from "@/lib/financas/periodo";
import { CAMPOS_GERENCIAIS } from "@/lib/financas/recorte";
import type { lerFiltroGerencial } from "@/lib/gerencial-dados";

/** Período, titular, conta, categoria, centro de custo e empreendimento: os mesmos filtros no painel e nos relatórios. */
export function Filtros({
  rota,
  lido,
  manter = {},
  vazio,
}: {
  rota: string;
  lido: ReturnType<typeof lerFiltroGerencial>;
  manter?: Record<string, string>;
  /** O período não tem nada: no dia 1º, oferece o mês que fechou. */
  vazio?: boolean;
}) {
  const { params, periodo, filtro } = lido;
  const link = (p: string) => {
    const q = new URLSearchParams(params);
    for (const c of ["periodo", "de", "ate"]) q.delete(c);
    if (p !== "mes") q.set("periodo", p);
    if (p === "personalizado") {
      q.set("de", filtro.inicio);
      q.set("ate", filtro.fim);
    }
    for (const [k, v] of Object.entries(manter)) q.set(k, v);
    return `${rota}${q.size ? `?${q}` : ""}`;
  };
  const anterior = deslocarMes(filtro.inicio.slice(0, 7), -1);
  const doAnterior = new URLSearchParams({ ...Object.fromEntries(params), ...manter, mes: anterior });
  return (
    <div className="nao-imprimir">
      <Recolher resumo={lido.rotulo} aberto={periodo === "personalizado"}>
        <nav aria-label="Período" className="trilho -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:px-0">
          {PERIODOS.map((p) => (
            <Link
              key={p.valor}
              href={link(p.valor)}
              scroll={false}
              className="chip shrink-0"
              data-ativo={periodo === p.valor}
              aria-current={periodo === p.valor ? "true" : undefined}
            >
              {p.rotulo}
            </Link>
          ))}
        </nav>
        {periodo === "personalizado" && (
          <form className="flex w-full flex-wrap items-end gap-3 py-2" action={rota}>
            {[...params, ...Object.entries(manter)]
              .filter(([k]) => k !== "de" && k !== "ate")
              .map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
            <label className="rotulo">
              De
              <input type="date" name="de" defaultValue={filtro.inicio} className="campo mt-1 w-44" required />
            </label>
            <label className="rotulo">
              Até
              <input type="date" name="ate" defaultValue={filtro.fim} className="campo mt-1 w-44" required />
            </label>
            <button className="btn btn-primario">Ver período</button>
          </form>
        )}
        <FiltroRecorte campos={CAMPOS_GERENCIAIS} className="-mx-4 px-4 md:mx-0 md:px-0" />
      </Recolher>
      {vazio && periodo === "mes" && (
        <Link href={`${rota}?${doAnterior}`} className="text-marca inline-flex min-h-11 w-full items-center text-[14px] font-medium hover:underline">
          Nada em {rotuloMes(filtro.inicio.slice(0, 7)).toLowerCase()}. Ver {rotuloMes(anterior).toLowerCase()}
        </Link>
      )}
    </div>
  );
}
