// Provedores bancários disponíveis. Hoje só o simulado.
import { criarProvedorSimulado } from "./simulado";
import { ErroProvedor, type ProvedorBancario } from "./tipos";

const PROVEDORES: ProvedorBancario[] = [criarProvedorSimulado()];

/** O que é usado em conexões novas. */
export const provedorAtual = (): ProvedorBancario => PROVEDORES[0];

/**
 * O provedor simulado inventa transações: no site publicado ele não aparece, para não misturar dados falsos com os reais.
 * No ambiente de demonstração (npm run docker), BANCOS_SIMULADOS=1 libera a tela.
 */
export const bancosDisponiveis = (): boolean => !provedorAtual().simulado || process.env.NODE_ENV !== "production" || process.env.BANCOS_SIMULADOS === "1";

/** O provedor de uma conexão já feita (cada conexão guarda o seu). */
export function obterProvedor(id: string): ProvedorBancario {
  const p = PROVEDORES.find((x) => x.id === id);
  if (!p) throw new ErroProvedor("Esse provedor não está mais disponível.");
  return p;
}
