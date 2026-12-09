// Roda as migrações num Postgres embutido (PGlite) com um "auth" simulado
// e confere que um usuário nunca vê nem altera dados de outro.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
let db: PGlite;

async function como<T>(usuario: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${usuario}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role;`);
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  const dir = join(__dirname, "..", "migrations");
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
  await db.exec(`
    grant usage on schema public to authenticated;
    grant all on all tables in schema public to authenticated;
    insert into auth.users (id, email) values ('${A}', 'a@teste.test'), ('${B}', 'b@teste.test');
  `);
}, 60_000);

describe("banco de dados", () => {
  it("novo usuário ganha perfil, conta e as 12 categorias padrão", async () => {
    const r = await db.query<{ n: number }>(`select count(*)::int n from public.categorias where usuario_id = $1`, [A]);
    expect(r.rows[0].n).toBe(12);
    const p = await db.query(`select modo_cartao from public.usuarios where id = $1`, [A]);
    expect(p.rows).toHaveLength(1);
  });

  it("um usuário nunca vê dados de outro", async () => {
    await como(A, () =>
      db.query(`insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup)
                values ('saida', 2093, '2026-12-04', 'Uber', 'uber', 'x')`),
    );
    const vistoPorA = await como(A, () => db.query(`select * from public.transacoes`));
    const vistoPorB = await como(B, () => db.query(`select * from public.transacoes`));
    expect(vistoPorA.rows).toHaveLength(1);
    expect(vistoPorB.rows).toHaveLength(0);
    const catsB = await como(B, () => db.query<{ usuario_id: string }>(`select usuario_id from public.categorias`));
    expect(catsB.rows.every((c) => c.usuario_id === B)).toBe(true);
    const perfis = await como(B, () => db.query(`select * from public.usuarios`));
    expect(perfis.rows).toHaveLength(1);
  });

  it("não deixa inserir em nome de outro usuário", async () => {
    await expect(
      como(B, () =>
        db.query(`insert into public.transacoes (usuario_id, tipo, valor_centavos, descricao, descricao_normalizada, chave_dedup)
                  values ('${A}', 'saida', 100, 'x', 'x', 'x')`),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("B não altera nem apaga a transação de A", async () => {
    const upd = await como(B, () => db.query(`update public.transacoes set valor_centavos = 1`));
    const del = await como(B, () => db.query(`delete from public.transacoes`));
    expect(upd.affectedRows).toBe(0);
    expect(del.affectedRows).toBe(0);
    const r = await db.query<{ valor_centavos: number }>(`select valor_centavos from public.transacoes`);
    expect(Number(r.rows[0].valor_centavos)).toBe(2093);
  });

  it("não deixa usar a categoria de outro usuário", async () => {
    const catA = (await db.query<{ id: string }>(`select id from public.categorias where usuario_id = $1 limit 1`, [A])).rows[0].id;
    await expect(
      como(B, () =>
        db.query(
          `insert into public.transacoes (tipo, valor_centavos, descricao, descricao_normalizada, chave_dedup, categoria_id)
                  values ('saida', 100, 'x', 'x', 'x', $1)`,
          [catA],
        ),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("recusa valor zero ou negativo", async () => {
    await expect(
      como(A, () =>
        db.query(`insert into public.transacoes (tipo, valor_centavos, descricao, descricao_normalizada, chave_dedup)
                  values ('saida', 0, 'x', 'x', 'x')`),
      ),
    ).rejects.toThrow(/check/);
  });

  it("excluir conta apaga todos os dados do usuário", async () => {
    await db.exec(`grant delete on auth.users to authenticated;`); // a função é security definer; no Supabase o dono é postgres
    await como(A, () => db.query(`select public.excluir_minha_conta()`));
    for (const t of ["usuarios", "contas", "categorias", "transacoes"]) {
      const col = t === "usuarios" ? "id" : "usuario_id";
      const r = await db.query<{ n: number }>(`select count(*)::int n from public.${t} where ${col} = $1`, [A]);
      expect(r.rows[0].n).toBe(0);
    }
    const b = await db.query<{ n: number }>(`select count(*)::int n from public.categorias where usuario_id = $1`, [B]);
    expect(b.rows[0].n).toBe(12);
  });
});
