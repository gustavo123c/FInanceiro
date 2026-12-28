import type { MetaDoMes } from "@/lib/financas/metas";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { Dobra } from "@/components/ui/Dobra";
import { Comemorar } from "./Comemorar";

function Barra({ m, mes }: { m: MetaDoMes; mes: string }) {
  const limite = m.tipo === "limite_categoria";
  const f = m.valorCentavos > 0 ? Math.max(0, m.atual) / m.valorCentavos : 0;
  const estourou = limite && f > 1;
  const perto = limite && !estourou && f >= 0.8;
  const batida = !limite && f >= 1;
  const cor = estourou ? "var(--perigo)" : perto ? "var(--alerta)" : limite ? "var(--marca)" : "var(--entrada)";
  return (
    <li className="py-2.5">
      <div className="flex items-baseline gap-2 text-[14px]">
        <span className="min-w-0 flex-1 truncate">{m.nome}</span>
        <span className="text-texto-2 shrink-0 text-[12.5px]">
          <span className="valor text-texto">{formatarBRL(Math.max(0, m.atual))}</span> de <span className="valor">{formatarBRL(m.valorCentavos)}</span>
        </span>
      </div>
      <div className="bg-superficie-2 mt-1.5 h-1.5 rounded-full">
        <div
          className={`barra-cresce h-full rounded-full ${batida ? "meta-batida" : ""}`}
          style={{ width: `${Math.max(2, Math.min(1, f) * 100)}%`, background: cor }}
        />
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

/** Limites e metas do mês. Recolhido, já diz se algum limite passou. */
export function MetasDoMes({ metas, mes }: { metas: MetaDoMes[]; mes: string }) {
  const limites = metas.filter((m) => m.tipo === "limite_categoria" && m.valorCentavos > 0);
  const passaram = limites.filter((m) => m.atual > m.valorCentavos);
  const perto = limites.filter((m) => m.atual <= m.valorCentavos && m.atual >= m.valorCentavos * 0.8);
  return (
    <Dobra
      titulo="Limites e metas"
      valor={
        passaram.length === 1
          ? `${passaram[0].nome} passou`
          : passaram.length
            ? `${passaram.length} passaram`
            : perto.length
              ? `${perto.length} perto do fim`
              : "Tudo dentro"
      }
      tom={passaram.length ? "text-perigo" : perto.length ? "text-alerta" : ""}
    >
      <ul>
        {metas.map((m) => (
          <Barra key={m.id} m={m} mes={mes} />
        ))}
      </ul>
    </Dobra>
  );
}
