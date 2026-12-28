import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";

/** Período e filtros num botão só, com o que está valendo escrito nele. */
export function Recolher({ resumo, aberto, children }: { resumo: string; aberto?: boolean; children: ReactNode }) {
  return (
    <details className="recolher nao-imprimir" open={aberto}>
      <summary>
        <SlidersHorizontal className="size-4 shrink-0" aria-hidden />
        {resumo}
      </summary>
      <div className="flex flex-col gap-2 pt-2 pb-4">{children}</div>
    </details>
  );
}
