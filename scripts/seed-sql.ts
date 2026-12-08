// Gera o SQL que carrega os dados de dezembro/2026 na conta de um usuário que já existe.
// Uso: npx tsx scripts/seed-sql.ts email@exemplo.com > seed.sql  (rodar no SQL editor do Supabase)
import { SEED_DEZEMBRO, MODO_CARTAO_SEED } from "../src/lib/financas/seed-dezembro";
import { normalizar } from "../src/lib/financas/texto";

const email = process.argv[2];
if (!email) throw new Error("Informe o e-mail do usuário");
const q = (v: string | null | undefined) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);

const valores = SEED_DEZEMBRO.map(
  (m) =>
    `(${q(m.tipo)}, ${m.valorCentavos}, ${m.data ? `'${m.data}'::date` : "null::date"}, ${q(m.descricao)}, ${q(normalizar(m.descricao))}, ${q(m.categoria)}, ${q(m.pessoa)}, ${q(m.formaPagamento)}, ${!!m.ehPagamentoFatura})`,
).join(",\n    ");

const pessoas = [...new Set(SEED_DEZEMBRO.map((m) => m.pessoa).filter(Boolean))] as string[];

console.log(`do $$
declare
  uid uuid := (select id from auth.users where email = ${q(email)});
  conta uuid;
begin
  if uid is null then raise exception 'usuário não encontrado'; end if;
  update public.usuarios set modo_cartao = '${MODO_CARTAO_SEED}', onboarding_ok = true where id = uid;
  select id into conta from public.contas where usuario_id = uid order by criado_em limit 1;
  insert into public.pessoas (usuario_id, nome, nome_normalizado)
  values ${pessoas.map((p) => `(uid, ${q(p)}, ${q(normalizar(p))})`).join(", ")}
  on conflict (usuario_id, nome_normalizado) do nothing;

  insert into public.transacoes (usuario_id, tipo, valor_centavos, data, descricao, descricao_normalizada,
    conta_id, categoria_id, pessoa_id, forma_pagamento, eh_pagamento_fatura, origem, chave_dedup)
  select uid, s.tipo::public.tipo_movimento, s.valor, s.data, s.descricao, s.norm, conta,
    (select id from public.categorias c where c.usuario_id = uid and c.nome = s.categoria),
    (select id from public.pessoas p where p.usuario_id = uid and p.nome = s.pessoa),
    s.forma::public.forma_pagamento, s.fatura, 'manual',
    coalesce(s.data::text, 'sem-data') || '|' || s.valor || '|' || s.norm || '|' || conta
  from (values
    ${valores}
  ) as s(tipo, valor, data, descricao, norm, categoria, pessoa, forma, fatura);
end $$;`);
