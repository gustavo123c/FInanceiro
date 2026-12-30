"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { rioDoMes, type Braco, type ChaveDoMes, type TotaisDoMes } from "@/lib/financas/rio";
import { Numero } from "@/components/ui/Numero";

/** Largura do desenho em unidades do SVG; na tela ele estica até os nomes. */
const L = 300;
const FOZ = L - 12;

const COR: Record<ChaveDoMes, string> = {
  saldo: "var(--entrada)",
  entradas: "var(--entrada)",
  saidas: "var(--marca)",
  investido: "color-mix(in oklab, var(--marca) 45%, var(--serie-gasto))",
};
/** As categorias são tons da mesma terracota, da maior para a menor: quem distingue é o nome ao lado, não um arco-íris. */
const TONS = [100, 72, 46, 22].map((p) => `color-mix(in oklab, var(--marca) ${p}%, var(--superficie-3))`);

const pct = (f: number) => `${f > 0 && f < 0.01 ? "menos de 1" : Math.round(f * 100)}%`;

function margem({ sai, chega, altura }: Braco) {
  const m = FOZ / 2;
  const ponta = Math.min(12, altura / 2);
  return `M8,${sai}C${m},${sai} ${m},${chega} ${FOZ},${chega}a${ponta},${altura / 2} 0 0 1 0,${altura}C${m},${chega + altura} ${m},${sai + altura} 8,${sai + altura}Z`;
}

/** De quanto em quanto se repete o brilho da água: anda essa distância e recomeça sem emenda. */
const ONDA = 150;

/**
 * O mês como um rio: o que entrou corre da esquerda e se divide em gastos, investido e o que sobrou.
 * Quando se gasta mais do que entrou, a nascente mostra em vermelho a parte que faltou.
 * Sem key={mes}: ao trocar de mês os braços e o número andam do valor antigo para o novo.
 */
export function RioDoMes({
  nomeMes,
  totais,
  maiores,
  children,
}: {
  nomeMes: string;
  totais: TotaisDoMes;
  /** As maiores categorias de gasto do mês, da maior para a menor */
  maiores: { categoria: string; total: number }[];
  children?: ReactNode;
}) {
  const leito = useId();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const { bracos, entrou, faltou, falta, altura } = rioDoMes(totais, maiores);
  const aberto = bracos.some((b) => b.chave.startsWith("cat:"));
  // O caminho escolhido pode não existir no mês seguinte.
  const existe = escolhida !== null && (["entradas", "saldo", "saidas"].includes(escolhida) || bracos.some((b) => b.chave === escolhida));
  const ativa = existe ? escolhida : "saldo";
  const destaque = existe && bracos.some((b) => b.chave === escolhida) ? escolhida : null;

  const rotulos: Record<string, string> = { saldo: falta > 0 ? "Faltou" : "Sobrou", entradas: "Entrou", saidas: "Gastos", investido: "Investido" };
  const rotulo = (c: string) => rotulos[c] ?? c.slice(4);
  const valor = (c: string) => (c === "saldo" ? Math.abs(totais.saldo) : (bracos.find((b) => b.chave === c)?.valor ?? totais[c as ChaveDoMes]));
  const cor = (c: string) => COR[c as ChaveDoMes] ?? TONS[maiores.findIndex((m) => `cat:${m.categoria}` === c)] ?? "var(--serie-gasto)";
  const tocar = (c: string) => setEscolhida((antes) => (antes === c ? null : c));

  let nota: ReactNode = null;
  if (ativa === "saldo") nota = bracos.length ? children : "Nada lançado neste mês";
  else if (ativa === "entradas") nota = totais.entradas > 0 ? "Tudo o que entrou no mês" : "Nada entrou neste mês";
  else if (ativa.startsWith("cat:")) nota = `${pct(valor(ativa) / totais.saidas)} dos gastos`;
  else if (totais.entradas > 0) nota = `${pct(valor(ativa) / totais.entradas)} do que entrou`;

  const nome = (c: string, corDoNome = cor(c), style?: CSSProperties) => (
    <button key={c} type="button" className="rio-nome" aria-pressed={existe && escolhida === c} onClick={() => tocar(c)} style={style}>
      <span className="rio-rotulo">
        <i style={{ background: corDoNome }} aria-hidden />
        <span>{rotulo(c)}</span>
      </span>
      <span className="valor">{formatarBRL(valor(c))}</span>
    </button>
  );

  return (
    <section className="rio" aria-label={`Resumo de ${nomeMes}`}>
      <h2>{`${rotulo(ativa)} em ${nomeMes}`}</h2>
      <p className="rio-numero numero-chega" style={{ "--letras": formatarBRL(valor(ativa)).length } as CSSProperties}>
        <Numero centavos={valor(ativa)} className="valor" />
      </p>
      <p className="rio-nota" aria-live="polite">
        {nota}
      </p>
      {bracos.length > 0 && (
        <>
          <div className="rio-nascente">
            {nome("entradas")}
            {falta > 0 && nome("saldo", "var(--perigo)")}
            {aberto && nome("saidas")}
          </div>
          <div className="rio-leito" style={{ height: altura }}>
            <div className="rio-cortina" data-cursor="Ver">
              <div>
                <svg viewBox={`0 0 ${L} ${altura}`} preserveAspectRatio="none" aria-hidden>
                  <defs>
                    {/* O brilho só passa por onde há água; com um caminho escolhido, só por ele. */}
                    <clipPath id={leito}>
                      {bracos
                        .filter((b) => !destaque || destaque === b.chave)
                        .map((b) => (
                          <path key={b.chave} d={margem(b)} />
                        ))}
                    </clipPath>
                    <linearGradient id={`${leito}-luz`}>
                      <stop offset="0" stopColor="#fff" stopOpacity="0" />
                      <stop offset="0.5" stopColor="#fff" stopOpacity="0.22" />
                      <stop offset="1" stopColor="#fff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {bracos.map((b) => (
                    <g key={b.chave} className="rio-braco" style={{ opacity: destaque && destaque !== b.chave ? 0.22 : 1 }} onClick={() => tocar(b.chave)}>
                      <path className="rio-agua" d={margem(b)} style={{ fill: cor(b.chave) }} />
                    </g>
                  ))}
                  <g clipPath={`url(#${leito})`} className="rio-luz">
                    <g className="rio-corrente">
                      {[-ONDA, 0, ONDA].map((x) => (
                        <rect key={x} x={x} width={ONDA * 0.6} height={altura} fill={`url(#${leito}-luz)`} />
                      ))}
                    </g>
                  </g>
                  {entrou > 0 && <rect width="6" height={entrou} style={{ fill: COR.entradas }} />}
                  {faltou > 0 && <rect y={entrou} width="6" height={faltou} style={{ fill: "var(--perigo)" }} />}
                </svg>
              </div>
            </div>
            {bracos.map((b, i) => nome(b.chave, undefined, { top: b.meio, "--i": i } as CSSProperties))}
          </div>
        </>
      )}
    </section>
  );
}
