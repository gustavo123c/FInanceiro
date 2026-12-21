import "server-only";
import { createClient } from "@supabase/supabase-js";
import { REDE, SUPABASE_URL } from "@/lib/supabase/config";

/**
 * Cliente com a chave secreta (service role): ignora o RLS.
 * Usado SÓ para criar contas de membros a pedido de um admin, depois de conferir o papel dele.
 * Nunca importe isto em componente de navegador.
 */
export function clienteAdmin() {
  const url = SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) return null;
  return createClient(url, chave, { ...REDE, auth: { persistSession: false, autoRefreshToken: false } });
}
