import Link from "next/link";
import { AlertTriangle, CheckCircle2, Target, TrendingDown, TrendingUp } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Previsao } from "@/lib/financas/analise";

export interface MetaDoMes {
  id: string;
  nome: string;
  tipo: "limite_categoria" | "guardar" | "investir";
  valorCentavos: number;
  atual: number;
  cor: string | null;
}

function Barra({ m }: { m: MetaDoMes }) {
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
        <div className="barra-cresce h-full rounded-full" style={{ width: `${Math.max(2, Math.min(1, f) * 100)}%`, background: cor }} />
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
            </>
          ) : (
            <>Faltam {formatarBRL(m.valorCentavos - Math.max(0, m.atual))}</>
          )}
        </p>
      )}
    </li>
  );
}

/** Tela inicial: como o mês deve terminar no ritmo atual e os limites/metas definidos em Ajustes. */
export function MetasDoMes({
  previsao,
  metas,
  nomeDoMes,
  ultimoDia,
  podeEditar,
}: {
  previsao: Previsao | null;
  metas: MetaDoMes[];
  nomeDoMes: string;
  ultimoDia: number;
  podeEditar: boolean;
}) {
  if (!previsao && !metas.length) return null;
  const negativo = previsao ? previsao.saldoPrevisto < 0 : false;
  const falta = previsao ? previsao.gastoPrevisto - previsao.gastoAteHoje : 0;
  return (
    <section className="card p-5" aria-labelledby="titulo-plano">
      <h2 id="titulo-plano" className="titulo-secao flex items-center gap-2">
        <Target className="text-marca size-4" aria-hidden /> {previsao ? `Como ${nomeDoMes} deve terminar` : "Limites e metas"}
      </h2>

      {previsao && (
        <div className="mt-3">
          <p className="text-texto-2 text-[13px]">No ritmo atual, você fecha o mês com</p>
          <p className={`valor mt-0.5 flex items-center gap-1.5 text-[24px] leading-tight font-semibold ${negativo ? "text-perigo" : ""}`}>
            {negativo ? <TrendingDown className="size-5" aria-hidden /> : <TrendingUp className="text-entrada size-5" aria-hidden />}
            {formatarBRL(previsao.saldoPrevisto)}
          </p>
          <p className="text-texto-3 mt-1 text-[12px]">
            {falta > 0 ? (
              <>
                Ainda deve gastar cerca de <span className="valor">{formatarBRL(falta)}</span> até o dia {ultimoDia}
                {previsao.baseadaEm === "historico" ? ", pelo jeito dos últimos meses" : ""}. Conta só o que já entrou.
              </>
            ) : (
              "Conta só o que já entrou."
            )}
          </p>
        </div>
      )}

      {metas.length > 0 ? (
        <ul className={`divide-borda divide-y ${previsao ? "border-borda mt-4 border-t pt-1" : "mt-2"}`}>
          {metas.map((m) => (
            <Barra key={m.id} m={m} />
          ))}
        </ul>
      ) : (
        podeEditar && (
          <Link href="/ajustes#metas" className="text-marca mt-3 flex min-h-11 items-center text-[13px] font-medium hover:underline">
            Definir limite por categoria (ex.: Comida até R$ 600)
          </Link>
        )
      )}
    </section>
  );
}
