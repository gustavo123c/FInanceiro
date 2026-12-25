import { formatarBRL } from "@/lib/financas/dinheiro";
import type { TipoMovimento } from "@/lib/financas/tipos";

/** Valor de uma transação: gasto "− R$ 24,50" na cor do texto; entrada "+ R$ 65,00" verde. */
export function ValorTransacao({ tipo, centavos, className = "" }: { tipo: TipoMovimento; centavos: number; className?: string }) {
  const txt = tipo === "entrada" ? formatarBRL(centavos, { sinal: true }) : tipo === "saida" ? formatarBRL(-centavos) : formatarBRL(centavos);
  const cor = tipo === "entrada" ? "text-entrada" : tipo === "saida" ? "text-texto" : "text-texto-2";
  return <span className={`valor font-medium ${cor} ${className}`}>{txt}</span>;
}

/** Subtotal de um dia/grupo (já com sinal: negativo = gastou mais do que entrou). */
export function ValorLiquido({ centavos, className = "" }: { centavos: number; className?: string }) {
  return (
    <span className={`valor ${centavos > 0 ? "text-entrada" : "text-texto-2"} ${className}`}>
      {centavos === 0 ? formatarBRL(0) : formatarBRL(centavos, { sinal: true })}
    </span>
  );
}
