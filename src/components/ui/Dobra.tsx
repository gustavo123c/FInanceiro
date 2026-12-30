import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Um assunto recolhido numa linha: o nome e a resposta curta à vista, o resto ao tocar.
 * É o jeito de tirar da tela o que não pede ação agora sem esconder que existe. Na impressão, abre sozinho (ver BotaoImprimir).
 */
export function Dobra({
  id,
  titulo,
  valor,
  tom = "",
  aberta,
  className = "",
  children,
}: {
  id?: string;
  titulo: ReactNode;
  /** A resposta curta, à direita: um número ou poucas palavras */
  valor?: ReactNode;
  tom?: string;
  aberta?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details id={id} open={aberta} className={`dobra ao-rolar ${className}`}>
      <summary>
        <h2>{titulo}</h2>
        {valor !== undefined && valor !== null && <span className={`dobra-valor ${tom}`}>{valor}</span>}
        <ChevronDown className="dobra-seta" aria-hidden />
      </summary>
      <div className="dobra-corpo">{children}</div>
    </details>
  );
}

/** A explicação de uma conta: existe para quem duvida do número, e não disputa atenção com ele. */
export function ComoFunciona({ titulo = "Como a conta é feita", children }: { titulo?: string; children: ReactNode }) {
  return (
    <details className="como">
      <summary>{titulo}</summary>
      <div>{children}</div>
    </details>
  );
}
