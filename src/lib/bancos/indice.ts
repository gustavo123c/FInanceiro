// Provedores bancários disponíveis. Hoje só o simulado.
import { criarProvedorSimulado } from "./simulado";
import { ErroProvedor, type ProvedorBancario } from "./tipos";

const PROVEDORES: ProvedorBancario[] = [criarProvedorSimulado()];

/** O que é usado em conexões novas. */
export const provedorAtual = (): ProvedorBancario => PROVEDORES[0];

/** O provedor de uma conexão já feita (cada conexão guarda o seu). */
export function obterProvedor(id: string): ProvedorBancario {
  const p = PROVEDORES.find((x) => x.id === id);
  if (!p) throw new ErroProvedor("Esse provedor não está mais disponível.");
  return p;
}
