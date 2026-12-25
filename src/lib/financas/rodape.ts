// Linhas de extrato e de planilha que não são dinheiro que andou: saldos e somas.
import { normalizar } from "./texto";

/** Alguns bancos põem o saldo no meio dos lançamentos ("Saldo anterior", "S A L D O"). "Saldo do sofá" é uma compra. */
export function ehLinhaDeSaldo(descricao: string): boolean {
  return /^(saldo( (do )?(anterior|dia|atual|final|inicial|total|disponivel|em conta|bloqueado).*)?|s a l d o.*)$/.test(normalizar(descricao));
}

/** "Total", "Subtotal", "Total de saídas", "Total geral". "Total Express frete" é uma compra. */
export function ehLinhaDeTotal(descricao: string): boolean {
  return /^(sub ?)?total( (geral|parcial|do|da|de|dos|das|em|no|r|mes|periodo|entradas?|saidas?|gastos?|despesas?|receitas?|creditos?|debitos?|\d)\b.*)?$/.test(
    normalizar(descricao),
  );
}
