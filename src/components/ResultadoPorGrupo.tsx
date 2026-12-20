import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { resultadoPorGrupo } from "@/lib/financas/calculos";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { NENHUM } from "@/lib/financas/recorte";
import type { ModoCartao } from "@/lib/financas/tipos";
import type { TransacaoVista } from "@/lib/tipos-app";

const GRUPOS = {
  empreendimento: { titulo: "Resultado por empreendimento", vazio: "Sem empreendimento" },
  centro: { titulo: "Resultado por centro de custo", vazio: "Sem centro de custo" },
} as const;

/** Quanto entrou, saiu e sobrou em cada empreendimento ou centro de custo. Não aparece se nenhum lançamento do período usa um. */
export function ResultadoPorGrupo({
  por,
  movs,
  modo,
  link,
  limite,
  className = "",
}: {
  por: keyof typeof GRUPOS;
  movs: TransacaoVista[];
  modo: ModoCartao;
  /** endereço da mesma tela mostrando só aquele grupo */
  link: (id: string) => string;
  limite?: number;
  className?: string;
}) {
  const idDe = (t: TransacaoVista) => (por === "empreendimento" ? t.empreendimentoId : t.centroCustoId);
  const nomes = new Map(movs.map((t) => [idDe(t), por === "empreendimento" ? t.empreendimento : t.centroCusto]));
  const grupos = resultadoPorGrupo(movs, idDe, modo);
  if (!grupos.some((g) => g.id)) return null;
  const mostrados = limite ? grupos.slice(0, limite) : grupos;
  const maior = Math.max(1, ...grupos.map((g) => Math.max(g.entradas, g.saidas + g.investido)));
  const t = GRUPOS[por];
  const largura = (v: number) => ({ width: v > 0 ? `${Math.max(1.5, (v / maior) * 100)}%` : 0 });

  return (
    <section aria-labelledby={`titulo-por-${por}`} className={`card min-w-0 p-5 ${className}`}>
      <h2 id={`titulo-por-${por}`} className="titulo-secao">
        {t.titulo}
      </h2>
      <p className="text-texto-2 mt-0.5 mb-3 text-[13px]">Entradas menos gastos e investimentos. Toque em um para ver só ele.</p>
      <ul className="-mx-2">
        {mostrados.map((g) => (
          <li key={g.id ?? NENHUM}>
            <Link href={link(g.id ?? NENHUM)} className="group hover:bg-superficie-2 toque block rounded-lg px-2 py-2.5">
              <span className="flex items-center gap-2 text-[14px]">
                <span className={`min-w-0 flex-1 truncate ${g.id ? "font-medium" : "text-texto-2"}`}>{g.id ? (nomes.get(g.id) ?? "Outro") : t.vazio}</span>
                <span className={`valor shrink-0 font-medium ${g.saldo > 0 ? "text-entrada" : ""}`}>{formatarBRL(g.saldo, { sinal: true })}</span>
                <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
              </span>
              <span className="mt-1.5 mr-6 block space-y-0.5" aria-hidden>
                <span className="barra-cresce block h-1.5 rounded-full" style={{ ...largura(g.entradas), background: "var(--entrada)" }} />
                <span className="barra-cresce block h-1.5 rounded-full" style={{ ...largura(g.saidas + g.investido), background: "var(--serie-gasto)" }} />
              </span>
              <span className="valor text-texto-3 mt-1 block text-[12px]">
                {[`entrou ${formatarBRL(g.entradas)}`, `gastou ${formatarBRL(g.saidas)}`, g.investido ? `investiu ${formatarBRL(g.investido)}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {mostrados.length < grupos.length && (
        <p className="text-texto-3 mt-2 text-[12px]">
          Mostrando {mostrados.length} de {grupos.length}. A lista completa está em Relatórios.
        </p>
      )}
    </section>
  );
}
