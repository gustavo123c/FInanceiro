import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { Comemorar } from "./Comemorar";

export interface MetaDoMes {
  id: string;
  nome: string;
  tipo: "limite_categoria" | "guardar" | "investir";
  valorCentavos: number;
  atual: number;
  cor: string | null;
}

function Barra({ m, mes }: { m: MetaDoMes; mes: string }) {
  const limite = m.tipo === "limite_categoria";
  const f = m.valorCentavos > 0 ? Math.max(0, m.atual) / m.valorCentavos : 0;
  const estourou = limite && f > 1;
  const perto = limite && !estourou && f >= 0.8;
  const batida = !limite && f >= 1;
  const cor = estourou ? "var(--perigo)" : perto ? "var(--alerta)" : limite ? (m.cor ?? "var(--serie-gasto)") : "var(--entrada)";
  return (
    <li className="py-2.5">
      <div className="flex items-baseline gap-2 text-[14px]">
        <span className="min-w-0 flex-1 truncate">{m.nome}</span>
        <span className="text-texto-2 shrink-0 text-[12.5px]">
          <span className="valor text-texto">{formatarBRL(Math.max(0, m.atual))}</span> de <span className="valor">{formatarBRL(m.valorCentavos)}</span>
        </span>
      </div>
      <div className="bg-superficie-2 mt-1.5 h-1.5 rounded-full">
        <div className={`h-full rounded-full ${batida ? "meta-batida" : ""}`} style={{ width: `${Math.max(2, Math.min(1, f) * 100)}%`, background: cor }} />
      </div>
      {(estourou || perto || batida || !limite) && (
        <p
          className={`mt-1 flex items-center gap-1 text-[12px] ${estourou ? "text-perigo" : perto ? "text-alerta" : batida ? "text-entrada" : "text-texto-3"}`}
        >
          {estourou ? (
            <>
              <AlertTriangle className="size-3.5" aria-hidden /> Passou {formatarBRL(m.atual - m.valorCentavos)} do limite
            </>
          ) : perto ? (
            <>
              <AlertTriangle className="size-3.5" aria-hidden /> Perto do limite · restam {formatarBRL(m.valorCentavos - m.atual)}
            </>
          ) : batida ? (
            <>
              <CheckCircle2 className="size-3.5" aria-hidden /> Meta batida
              <Comemorar chave={`${m.id}:${mes}`} />
            </>
          ) : (
            <>Faltam {formatarBRL(m.valorCentavos - Math.max(0, m.atual))}</>
          )}
        </p>
      )}
    </li>
  );
}

/** Limites e metas do mês, com o quanto falta. */
export function MetasDoMes({ metas, mes }: { metas: MetaDoMes[]; mes: string }) {
  return (
    <section className="painel" aria-labelledby="titulo-metas">
      <h2 id="titulo-metas" className="titulo-secao">
        Limites e metas
      </h2>
      <ul className="divide-borda mt-1 divide-y">
        {metas.map((m) => (
          <Barra key={m.id} m={m} mes={mes} />
        ))}
      </ul>
    </section>
  );
}
