// "transferi 200 para poupança", "tirei 100 da reserva", "saquei 50": o dinheiro só mudou de conta, não é gasto nem entrada.
import { normalizar } from "./texto";

interface ContaCitavel {
  id: string;
  nome: string;
  tipo: string;
}

const FOI = /\b(?:transferi|transferir|passei|mandei|coloquei|botei|depositei|guardei)\b.*?\b(?:para|pra|pro|na|no|em)\s+(?:(?:a|o|minha|meu|conta)\s+)*(.+)$/;
const VOLTOU = /\b(?:tirei|saquei|resgatei|peguei|transferi|passei)\b.*?\b(?:da|do|de)\s+(?:(?:minha|meu|conta)\s+)*(.+)$/;
const GUARDADO = /^(?:poupanca|reserva|cofrinho|caixinha|investimentos?)\b/;

/** A conta que começa o trecho. Nome inteiro primeiro; "poupança" também acha a única conta de investimento. */
function acharConta(trecho: string, contas: ContaCitavel[]): string | null {
  const porNome = contas
    .filter((c) => {
      const n = normalizar(c.nome);
      return n && (trecho === n || trecho.startsWith(`${n} `));
    })
    .sort((a, b) => b.nome.length - a.nome.length)[0];
  if (porNome) return porNome.id;
  const palavra = trecho.match(GUARDADO)?.[0];
  if (!palavra) return null;
  const comPalavra = contas.filter((c) => normalizar(c.nome).split(" ").includes(palavra));
  if (comPalavra.length === 1) return comPalavra[0].id;
  const guardadas = contas.filter((c) => c.tipo === "investimento");
  return !comPalavra.length && guardadas.length === 1 ? guardadas[0].id : null;
}

/** De qual conta para qual. O lado que a frase não diz sai da conta de sempre. null: não fala de duas contas da pessoa. */
export function lerEntreContas(texto: string, contas: ContaCitavel[], deSempre: string | null): { de: string; para: string } | null {
  const t = normalizar(texto);
  const ida = t.match(FOI)?.[1];
  const volta = t.match(VOLTOU)?.[1];
  let para = ida ? acharConta(ida, contas) : null;
  let de = volta ? acharConta(volta, contas) : null;
  const carteiras = contas.filter((c) => c.tipo === "carteira");
  if (!para && /^saquei\b/.test(t) && carteiras.length === 1) para = carteiras[0].id;
  if (!de && !para) return null;
  const outra = (id: string) => (deSempre && deSempre !== id ? deSempre : (contas.find((c) => c.id !== id && c.tipo === "corrente")?.id ?? null));
  de ??= outra(para!);
  para ??= outra(de!);
  return de && para && de !== para ? { de, para } : null;
}
