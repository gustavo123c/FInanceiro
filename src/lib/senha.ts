// Força da senha. Nível abaixo de 2 é recusado no cadastro, na equipe e na troca; o banco repete a regra em privado.senha_obvia.

export type ForcaSenha = { nivel: 0 | 1 | 2 | 3 | 4; rotulo: string };

const OBVIAS = /^(12345678|123456789|1234567890|password|senha123|senha1234|qwerty|abcdefgh|11111111|00000000)/i;

export function forcaSenha(senha: string, usuario = ""): ForcaSenha {
  if (!senha) return { nivel: 0, rotulo: "" };
  if (senha.length < 8) return { nivel: 1, rotulo: `Curta demais: faltam ${8 - senha.length}` };
  if (OBVIAS.test(senha) || /^(.)\1+$/.test(senha) || (usuario.length >= 3 && senha.toLowerCase().includes(usuario.toLowerCase())))
    return { nivel: 1, rotulo: "Fácil de adivinhar" };
  let pontos = 0;
  if (senha.length >= 12) pontos++;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) pontos++;
  if (/\d/.test(senha)) pontos++;
  if (/[^A-Za-z0-9]/.test(senha)) pontos++;
  if (pontos <= 1) return { nivel: 2, rotulo: "Razoável: misture números ou símbolos" };
  if (pontos === 2) return { nivel: 3, rotulo: "Boa" };
  return { nivel: 4, rotulo: "Forte" };
}

type Metodo = { method?: string; timestamp?: number };

/**
 * A troca de senha pede a senha atual? Sim para quem entrou com senha. Quem entrou por link ou pelo Google pode não ter
 * uma: aí só vale logo depois de entrar (15 minutos); passado esse tempo, precisa entrar de novo.
 */
export function comoTrocarSenha(amr: unknown, agoraSeg = Date.now() / 1000): "pedir-atual" | "livre" | "entrar-de-novo" {
  const metodos: Metodo[] = Array.isArray(amr) ? amr.filter((m): m is Metodo => !!m && typeof m === "object") : [];
  if (!metodos.length || metodos.some((m) => m.method === "password")) return "pedir-atual";
  const entrou = Math.max(...metodos.map((m) => Number(m.timestamp) || 0));
  return agoraSeg - entrou <= 15 * 60 ? "livre" : "entrar-de-novo";
}
