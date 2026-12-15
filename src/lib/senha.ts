// Medidor de força da senha da tela "Criar conta" (só orienta; a regra que vale é o mínimo de 8).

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
