import Link from "next/link";
import { AlertTriangle, CheckCircle2, Target, TrendingDown, TrendingUp } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Previsao } from "@/lib/financas/analise";
import type { Projecao } from "@/lib/financas/projecao";
import { GraficoProjecao } from "@/components/graficos/GraficoProjecao";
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

/** Tela inicial: quanto dá para gastar por dia, como o mês deve terminar e os limites/metas de Ajustes. */
export function MetasDoMes({
  previsao,
  projecao,
  metas,
  nomeDoMes,
  diaHoje,
  podeEditar,
  mes,
}: {
  previsao: Previsao | null;
  projecao: Projecao | null;
  metas: MetaDoMes[];
  nomeDoMes: string;
  diaHoje: number;
  podeEditar: boolean;
  /** aaaa-mm: a comemoração de meta batida acontece uma vez por mês */
  mes: string;
}) {
  if (!projecao && !metas.length) return null;
  const negativo = projecao ? projecao.saldoFinal < 0 : false;
  return (
    <section className="card p-5" aria-labelledby="titulo-plano">
      <h2 id="titulo-plano" className="titulo-secao flex items-center gap-2">
        <Target className="text-marca size-4" aria-hidden /> {projecao ? `Como ${nomeDoMes} deve terminar` : "Limites e metas"}
      </h2>

      {projecao && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="text-texto-2 text-[12.5px]">Pode gastar por dia</p>
              <p className={`valor mt-0.5 text-[24px] leading-tight font-semibold ${projecao.porDia === 0 ? "text-alerta" : "text-entrada"}`}>
                {formatarBRL(projecao.porDia)}
              </p>
              <p className="text-texto-3 mt-0.5 text-[12px]">
                {projecao.porDia === 0
                  ? "As contas fixas que faltam já passam do que sobrou."
                  : `nos ${projecao.diasRestantes} ${projecao.diasRestantes === 1 ? "dia" : "dias"} que faltam, sem ficar no vermelho`}
              </p>
            </div>
            <div>
              <p className="text-texto-2 text-[12.5px]">No ritmo atual, fecha com</p>
              <p className={`valor mt-0.5 flex items-center gap-1 text-[24px] leading-tight font-semibold ${negativo ? "text-perigo" : ""}`}>
                {negativo ? <TrendingDown className="size-5 shrink-0" aria-hidden /> : <TrendingUp className="text-entrada size-5 shrink-0" aria-hidden />}
                {formatarBRL(projecao.saldoFinal)}
              </p>
              <p className="text-texto-3 mt-0.5 text-[12px]">
                {projecao.fixasAPagar > 0 ? `com ${formatarBRL(projecao.fixasAPagar)} de contas fixas` : "contando o que já entrou"}
                {previsao?.baseadaEm === "historico" ? ", pelo jeito dos últimos meses" : ""}
              </p>
            </div>
          </div>

          {projecao.primeiroNegativo && (
            <p className="bg-perigo-suave text-perigo mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {projecao.primeiroNegativo.dia === diaHoje ? "Hoje" : `No dia ${projecao.primeiroNegativo.dia}`} o saldo do mês fica negativo
                {projecao.primeiroNegativo.causa ? (
                  <>
                    {" "}
                    com <b className="font-medium">{projecao.primeiroNegativo.causa.descricao}</b> ({formatarBRL(projecao.primeiroNegativo.causa.valorCentavos)}
                    )
                  </>
                ) : (
                  ""
                )}
                .
              </span>
            </p>
          )}

          <div className="mt-4">
            <GraficoProjecao dias={projecao.dias} hoje={diaHoje} nomeDoMes={nomeDoMes} />
          </div>
        </>
      )}

      {metas.length > 0 ? (
        <ul className={`divide-borda divide-y ${projecao ? "border-borda mt-4 border-t pt-1" : "mt-2"}`}>
          {metas.map((m) => (
            <Barra key={m.id} m={m} mes={mes} />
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
