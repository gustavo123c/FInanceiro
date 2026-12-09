// Cria o usuário de teste com os dados de dezembro/2026.
// Uso: npm run seed   (lê NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY do .env.local)
import { createClient } from "@supabase/supabase-js";
import { SEED_DEZEMBRO, MODO_CARTAO_SEED } from "../src/lib/financas/seed-dezembro";
import { chaveDuplicata, normalizar } from "../src/lib/financas/texto";

const EMAIL = process.env.SEED_EMAIL ?? "teste@gastos.test";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !chave) throw new Error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local");

const admin = createClient(url, chave, { auth: { persistSession: false } });

async function main() {
  // Recria o usuário do zero (a exclusão apaga tudo em cascata).
  const { data: lista } = await admin.auth.admin.listUsers();
  const antigo = lista?.users.find((u) => u.email === EMAIL);
  if (antigo) await admin.auth.admin.deleteUser(antigo.id);

  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, email_confirm: true });
  if (error) throw error;
  const uid = data.user.id;

  await admin.from("usuarios").update({ modo_cartao: MODO_CARTAO_SEED, onboarding_ok: true, nome: "Teste" }).eq("id", uid);

  const { data: cats } = await admin.from("categorias").select("id, nome").eq("usuario_id", uid);
  const { data: conta } = await admin.from("contas").select("id").eq("usuario_id", uid).single();
  const catId = new Map(cats!.map((c) => [c.nome, c.id]));

  const nomes = [...new Set(SEED_DEZEMBRO.map((m) => m.pessoa).filter(Boolean))] as string[];
  const { data: pessoas, error: ep } = await admin
    .from("pessoas")
    .insert(nomes.map((nome) => ({ usuario_id: uid, nome, nome_normalizado: normalizar(nome) })))
    .select("id, nome");
  if (ep) throw ep;
  const pessoaId = new Map(pessoas!.map((p) => [p.nome, p.id]));

  const linhas = SEED_DEZEMBRO.map((m) => ({
    usuario_id: uid,
    tipo: m.tipo,
    valor_centavos: m.valorCentavos,
    data: m.data,
    descricao: m.descricao,
    descricao_normalizada: normalizar(m.descricao),
    conta_id: conta!.id,
    categoria_id: m.categoria ? (catId.get(m.categoria) ?? null) : null,
    pessoa_id: m.pessoa ? (pessoaId.get(m.pessoa) ?? null) : null,
    forma_pagamento: m.formaPagamento ?? null,
    eh_pagamento_fatura: !!m.ehPagamentoFatura,
    origem: "manual",
    chave_dedup: chaveDuplicata({ ...m, contaId: conta!.id }),
  }));
  const { error: et } = await admin.from("transacoes").insert(linhas);
  if (et) throw et;

  console.log(`Usuário ${EMAIL} criado com ${linhas.length} lançamentos de dezembro/2026.`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
