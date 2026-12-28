import type { CSSProperties, ReactNode } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { Numero } from "./Numero";

/** O número da tela. Só um por página: se dois gritam, nenhum é ouvido. */
export function Destaque({ rotulo, centavos, tom = "", children }: { rotulo: string; centavos: number; tom?: string; children?: ReactNode }) {
  const texto = formatarBRL(centavos);
  return (
    <section className="destaque" aria-label={rotulo}>
      <h2>{rotulo}</h2>
      <p className={`destaque-numero numero-chega ${tom}`} style={{ "--letras": texto.length } as CSSProperties}>
        <Numero centavos={centavos} className="valor" />
      </p>
      {children && <div className="destaque-nota">{children}</div>}
    </section>
  );
}
