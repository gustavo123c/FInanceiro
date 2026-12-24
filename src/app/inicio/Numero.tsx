import { formatarBRL } from "@/lib/financas/dinheiro";

const DEZ = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Valor em que só os algarismos que mudaram rolam, como num contador de papel.
 * É transição (não keyframe): se o valor mudar no meio do caminho, a coluna segue dali para o novo destino.
 */
export function Numero({ centavos, className = "" }: { centavos: number; className?: string }) {
  const texto = formatarBRL(centavos);
  const letras = [...texto];
  return (
    <span className={`numero ${className}`}>
      <span className="sr-only">{texto}</span>
      <span aria-hidden data-nosnippet className="numero-visor">
        {letras.map((c, i) => {
          // A posição conta da direita: a casa dos centavos é sempre a mesma coluna.
          const casa = letras.length - i;
          return /\d/.test(c) ? (
            <span key={`d${casa}`} className="numero-casa">
              <span className="numero-fita" style={{ transform: `translateY(-${Number(c) * 10}%)` }}>
                {DEZ.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={`s${casa}`}>{c === " " ? "\u00a0" : c}</span>
          );
        })}
      </span>
    </span>
  );
}
