// O limite de uma categoria na hora de lançar: diz quando o gasto passa de 80% e quando estoura.
import { formatarBRL } from "./dinheiro";

/**
 * Frase para juntar ao "salvo". Só fala quando este gasto muda alguma coisa: chegou aos 80% ou já passou do limite.
 * Entre um e outro fica quieto, para não repetir a cada lanche.
 */
export function avisoDoLimite(p: { categoria: string; limite: number; antes: number; gasto: number }): string | null {
  const { categoria, limite, antes, gasto } = p;
  if (limite <= 0 || gasto <= 0) return null;
  const agora = antes + gasto;
  if (agora > limite) {
    return antes > limite
      ? `${categoria} já está ${formatarBRL(agora - limite)} acima do limite do mês`
      : `Passou do limite de ${categoria}: ${formatarBRL(agora)} de ${formatarBRL(limite)}`;
  }
  if (agora >= limite * 0.8 && antes < limite * 0.8) {
    const resto = limite - agora;
    return `Já usou ${Math.floor((agora / limite) * 100)}% do limite de ${categoria}. ${resto ? `Restam ${formatarBRL(resto)}` : "Não resta nada"} este mês`;
  }
  return null;
}
