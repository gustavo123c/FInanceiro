import { formatarData } from "@/lib/financas/datas";
import type { Sincronizacao } from "@/lib/tipos-app";

const quando = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const ORIGENS: Record<string, string> = { ofx: "Arquivo OFX", csv: "Arquivo CSV", pluggy: "Banco, pela Pluggy", simulado: "Banco simulado" };
const SITUACOES = {
  concluida: { rotulo: "Concluída", tom: "ok" },
  com_erros: { rotulo: "Com erros", tom: "alerta" },
  falhou: { rotulo: "Falhou", tom: "alerta" },
} as const;

/** Cada importação ou sincronização: quando começou e terminou, de onde veio e o que aconteceu com os itens. */
export function HistoricoSincronizacoes({ lista, comConta }: { lista: Sincronizacao[]; comConta?: boolean }) {
  if (!lista.length) return <p className="text-texto-2 py-4 text-[13.5px]">Nenhuma importação ainda.</p>;
  return (
    <ul className="divide-borda divide-y">
      {lista.map((s) => (
        <li key={s.id} className="space-y-1 py-3 text-[13.5px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{ORIGENS[s.origem] ?? s.origem}</span>
            {comConta && <span className="text-texto-2">{s.contaNome}</span>}
            <span className="selo" data-tom={SITUACOES[s.situacao].tom}>
              <span className="selo-ponto" aria-hidden />
              {SITUACOES[s.situacao].rotulo}
            </span>
          </div>
          <p className="text-texto-3 text-[12.5px]">
            Início {quando.format(new Date(s.iniciadaEm))} · Fim {quando.format(new Date(s.terminadaEm))}
            {s.periodo ? ` · Período ${formatarData(s.periodo.inicio)} a ${formatarData(s.periodo.fim)}` : ""}
          </p>
          <p className="text-texto-2 valor text-[12.5px]">
            {s.importadas} importadas · {s.ignoradas} ignoradas (já estavam aqui) · {s.comErro} com erro
          </p>
          {s.mensagem && <p className="text-perigo text-[12.5px]">{s.mensagem}</p>}
          {s.erros.length > 0 && (
            <details className="text-[12.5px]">
              <summary className="text-marca cursor-pointer py-1">Ver erros por linha</summary>
              <ul className="text-texto-2 max-h-40 overflow-y-auto">
                {s.erros.map((e, k) => (
                  <li key={k}>
                    Linha {e.linha}: {e.motivo}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
