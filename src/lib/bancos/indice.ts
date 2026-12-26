// Provedores bancários disponíveis: a Pluggy, para uma empresa só, e o simulado, para demonstração. Só no servidor.
import { criarProvedorPluggy } from "./pluggy";
import { criarProvedorSimulado } from "./simulado";
import { ErroProvedor, type ProvedorBancario } from "./tipos";

const simulado = criarProvedorSimulado();
let pluggy: { chave: string; provedor: ProvedorBancario } | null = null;

/**
 * O acesso pessoal da Pluggy lê as contas de quem o criou, sem separar quem está pedindo. Por isso ele vale só para
 * a empresa de PLUGGY_EMPRESA: sem essa variável, para ninguém.
 */
function pluggyDa(empresaId: string): ProvedorBancario | null {
  const [clientId, clientSecret, dona] = ["PLUGGY_CLIENT_ID", "PLUGGY_CLIENT_SECRET", "PLUGGY_EMPRESA"].map((n) => process.env[n]?.trim() ?? "");
  if (!clientId || !clientSecret || !dona || dona.toLowerCase() !== empresaId.toLowerCase()) return null;
  const chave = `${clientId}|${clientSecret}`;
  if (pluggy?.chave !== chave) {
    // Outro endereço só fora de produção, para testar sem falar com a Pluggy.
    const endereco = process.env.NODE_ENV === "production" ? undefined : process.env.PLUGGY_ENDERECO || undefined;
    pluggy = { chave, provedor: criarProvedorPluggy({ clientId, clientSecret }, { endereco }) };
  }
  return pluggy.provedor;
}

/** O simulado inventa transações: no site publicado ele não aparece, para não misturar dados falsos com os reais. */
const simuladoLiberado = () => process.env.NODE_ENV !== "production" || process.env.BANCOS_SIMULADOS === "1";

/** O que essa empresa usa em conexões novas, ou null se ela não pode conectar bancos. */
export const provedorAtual = (empresaId: string): ProvedorBancario | null => pluggyDa(empresaId) ?? (simuladoLiberado() ? simulado : null);

export const bancosDisponiveis = (empresaId: string): boolean => !!provedorAtual(empresaId);

/** O provedor de uma conexão já feita (cada conexão guarda o seu). */
export function obterProvedor(id: string, empresaId: string): ProvedorBancario {
  const p = id === "pluggy" ? pluggyDa(empresaId) : id === "simulado" ? simulado : null;
  if (!p) throw new ErroProvedor("Esse provedor não está mais disponível.");
  return p;
}
