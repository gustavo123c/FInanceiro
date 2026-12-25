import { AlertTriangle, Copy, Search, TrendingUp } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Detetive } from "@/lib/financas/assinaturas";

/** Avisos curtos do detetive (aumentos de preço e serviços parecidos). */
export function AvisosDetetive({ d, limite = 3 }: { d: Detetive; limite?: number }) {
  const avisos = [
    ...d.aumentos.map((a) => ({
      chave: `a-${a.descricao}`,
      icone: <TrendingUp className="text-alerta mt-0.5 size-4 shrink-0" aria-hidden />,
      texto: (
        <>
          <b className="font-medium">{a.descricao}</b> subiu de <span className="valor">{formatarBRL(a.de)}</span> para{" "}
          <span className="valor">{formatarBRL(a.para)}</span> (+{Math.round(((a.para - a.de) / a.de) * 100)}%).
        </>
      ),
    })),
    ...d.parecidas.map((p) => ({
      chave: `p-${p.grupo}`,
      icone: <Copy className="text-alerta mt-0.5 size-4 shrink-0" aria-hidden />,
      texto: (
        <>
          Você paga {p.nomes.length} serviços de {p.grupo}: {p.nomes.join(", ")} (<span className="valor">{formatarBRL(p.totalMensal)}</span>/mês). Usa todos?
        </>
      ),
    })),
  ].slice(0, limite);
  if (!avisos.length) return null;
  return (
    <ul className="space-y-2">
      {avisos.map((a) => (
        <li key={a.chave} className="bg-alerta-suave flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] leading-snug">
          {a.icone}
          <span>{a.texto}</span>
        </li>
      ))}
    </ul>
  );
}

/** Quantas aparecem antes de "Ver mais": as maiores vêm primeiro. */
const A_VISTA = 5;

/** Relatórios: tudo o que se repete todo mês, com o custo por mês e por ano. */
export function CartaoAssinaturas({ d }: { d: Detetive }) {
  if (!d.assinaturas.length) return null;
  const linha = (a: Detetive["assinaturas"][number]) => {
    const aumento = d.aumentos.find((x) => x.descricao === a.descricao);
    return (
      <li key={a.descricao} className="flex items-center gap-3 py-2.5 text-[14px]">
        <span className="min-w-0 flex-1">
          <span className="block truncate">{a.descricao}</span>
          <span className="text-texto-3 block text-[12px]">
            {a.cadastrada ? "Cadastrada em Ajustes" : a.meses >= 2 ? `Em ${a.meses} meses seguidos` : "Serviço de assinatura"}
            {a.grupo ? ` · ${a.grupo}` : ""}
          </span>
        </span>
        {aumento && (
          <span className="text-alerta flex items-center gap-1 text-[12px]">
            <AlertTriangle className="size-3.5" aria-hidden /> subiu
          </span>
        )}
        <span className="valor shrink-0">{formatarBRL(a.valorMensal)}</span>
      </li>
    );
  };
  return (
    <section aria-labelledby="titulo-assinaturas" className="painel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-assinaturas" className="titulo-secao flex items-center gap-2">
          <Search className="text-marca size-4" aria-hidden /> Assinaturas e contas fixas
        </h2>
        <p className="text-texto-2 text-[13px]">
          <span className="valor text-texto font-medium">{formatarBRL(d.totalMensal)}</span>/mês ·{" "}
          <span className="valor">{formatarBRL(d.totalMensal * 12)}</span>/ano
        </p>
      </div>
      <p className="text-texto-3 mt-0.5 text-[12px]">O que aparece todo mês nos seus lançamentos, mais as recorrências de Ajustes.</p>
      <div className="mt-3">
        <AvisosDetetive d={d} limite={6} />
      </div>
      <ul className="divide-borda mt-2 divide-y">{d.assinaturas.slice(0, A_VISTA).map(linha)}</ul>
      {d.assinaturas.length > A_VISTA && (
        <details className="group">
          <summary className="text-marca flex min-h-11 cursor-pointer list-none items-center text-[14px] font-medium group-open:hidden hover:underline">
            Ver mais {d.assinaturas.length - A_VISTA}
          </summary>
          <ul className="divide-borda border-borda divide-y border-t">{d.assinaturas.slice(A_VISTA).map(linha)}</ul>
        </details>
      )}
    </section>
  );
}
