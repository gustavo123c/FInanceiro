const VIDRO = "M36 24H168V42C194 52 202 68 202 92V192C202 214 190 226 168 226H36C14 226 2 214 2 192V92C2 68 10 52 36 42Z";
/** Do fundo até o ombro: é onde fica o "cheio". */
const FUNDO = 226;
const CHEIO = 50;

/** Pote de vidro que enche até `fracao` (0 a 1). O número ao lado diz o valor; aqui é só o desenho. */
export function Pote({ id, fracao, completo, className = "" }: { id: string; fracao: number; completo: boolean; className?: string }) {
  const corte = `vidro-${id}`;
  return (
    <svg viewBox="0 0 204 230" className={`pote block ${className}`} data-inclina="10" aria-hidden>
      <clipPath id={corte}>
        <path d={VIDRO} />
      </clipPath>
      <g clipPath={`url(#${corte})`}>
        <rect width="204" height="230" fill="var(--superficie-2)" />
        <g className="pote-nivel" style={{ transform: `translateY(${FUNDO - fracao * (FUNDO - CHEIO)}px)` }}>
          {fracao > 0 && (
            <path className="pote-onda" d="M-60 4Q-30 -5 0 4T60 4T120 4T180 4T240 4T300 4V240H-60Z" fill={completo ? "var(--entrada)" : "var(--marca)"} />
          )}
        </g>
        <path d="M17 90V190" stroke="#fff" strokeOpacity="0.32" strokeWidth="7" strokeLinecap="round" />
      </g>
      <path d={VIDRO} fill="none" stroke="var(--texto)" strokeWidth="3" />
      <rect x="26" y="2" width="152" height="24" rx="8" fill="var(--texto)" />
    </svg>
  );
}
