import "server-only";
import { cliente, tempoDeEspera, tentar } from "@/lib/limite-login";
import { comoTrocarSenha } from "@/lib/senha";

/**
 * Antes do que não tem volta (trocar a senha, ligar as duas etapas, excluir a conta): quem entrou com senha digita a atual;
 * quem entrou com o Google precisa ter entrado há pouco. Devolve a frase da recusa, ou null quando pode seguir.
 */
export async function provarQueESou(amr: Parameters<typeof comoTrocarSenha>[0], email: string, atual: string): Promise<string | null> {
  const modo = comoTrocarSenha(amr);
  if (modo === "entrar-de-novo") return "Por segurança, saia e entre de novo antes de continuar.";
  if (modo !== "pedir-atual") return null;
  if (!atual || atual.length > 200) return "Digite a sua senha atual.";
  const limite = await tentar("login", email);
  if (limite.segundos > 0) return `Muitas tentativas erradas. Espere ${tempoDeEspera(limite.segundos)} e tente de novo.`;
  // Um cliente à parte, para não mexer na sessão em uso; a sessão criada só para conferir é encerrada em seguida.
  const conferencia = cliente();
  const { error } = await conferencia.auth.signInWithPassword({ email, password: atual });
  if (error) return error.code === "invalid_credentials" ? "A senha atual não confere." : "Não foi possível conferir a senha agora. Tente de novo.";
  await Promise.all([limite.acertou(), conferencia.auth.signOut({ scope: "local" })]);
  return null;
}
