// Login por "usuário": o usuário digita só "ana.lima" e o Supabase recebe "ana.lima@meusgastos.local".
export const DOMINIO_LOGIN = "meusgastos.local";

export function emailDoUsuario(usuario: string): string {
  const u = usuario.trim().toLowerCase();
  return u.includes("@") ? u : `${u}@${DOMINIO_LOGIN}`;
}

/** Nome de usuário válido: letras minúsculas, números, ponto, hífen e sublinhado (3 a 40). */
export const PADRAO_USUARIO = /^[a-z0-9._-]{3,40}$/;
