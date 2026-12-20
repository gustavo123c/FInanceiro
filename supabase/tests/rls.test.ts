// Roda as migrações num Postgres embutido (PGlite) com um "auth" simulado e confere:
// - os dados antigos migram para uma empresa por usuário;
// - uma empresa nunca vê nem altera dados de outra;
// - papéis: admin / editor / visualizador;
// - auditoria, comentários e a regra de "pelo menos um admin".
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a"; // usuário antigo: vira admin da empresa A
const B = "00000000-0000-0000-0000-00000000000b"; // outra empresa
const C = "00000000-0000-0000-0000-00000000000c"; // visualizador na empresa de A
const D = "00000000-0000-0000-0000-00000000000d"; // editor na empresa de A
let db: PGlite;
let empresaA: string;

async function como<T>(usuario: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${usuario}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

/** Como o servidor chama as funções do cron: sem login (chave pública). */
async function comoAnon<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role anon;`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role;`);
  }
}

const inserirTransacao = (extra = "", valores = "") =>
  db.query(
    `insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup${extra})
     values ('saida', 100, '2026-12-05', 'x', 'x', 'x'${valores}) returning id`,
  );

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text,
      raw_app_meta_data jsonb not null default '{}', raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create table auth.mfa_factors (user_id uuid, status text);
    alter table auth.users add column instance_id uuid, add column aud text, add column role text, add column encrypted_password text,
      add column email_confirmed_at timestamptz, add column created_at timestamptz, add column updated_at timestamptz,
      add column confirmation_token text, add column recovery_token text, add column email_change text, add column email_change_token_new text;
    create table auth.identities (id uuid, user_id uuid, provider_id text, identity_data jsonb, provider text,
      last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
    create schema extensions;
    create function extensions.gen_salt(text, int) returns text language sql as $$ select 'sal' $$;
    create function extensions.crypt(text, text) returns text language sql as $$ select 'hash:' || md5($1) $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant execute on function auth.jwt() to authenticated;
    grant usage on schema public to authenticated;
    grant usage on schema public to anon;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant all on storage.objects to authenticated;
    -- como no Supabase: tabelas novas já nascem com permissão; o RLS e os revokes da migração restringem
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant all on sequences to authenticated;
  `);
  const dir = join(__dirname, "..", "migrations");
  const arquivos = readdirSync(dir).sort();
  const antigas = arquivos.filter((f) => f < "20261209");
  const novas = arquivos.filter((f) => f >= "20261209");
  for (const f of antigas) await db.exec(readFileSync(join(dir, f), "utf8"));

  // Usuário que já usava o app antes da migração, com um lançamento.
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@teste.test');`);
  await como(A, () =>
    db.query(`insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup)
              values ('saida', 2093, '2026-12-04', 'Uber', 'uber', 'x')`),
  );

  for (const f of novas) await db.exec(readFileSync(join(dir, f), "utf8"));
  empresaA = (await db.query<{ id: string }>(`select empresa_atual_id id from public.usuarios where id = $1`, [A])).rows[0].id;

  await db.exec(`
    -- B se cadastrou sozinho num período em que o cadastro estava aberto
    insert into privado.config values ('cadastro_aberto', 'sim');
    insert into auth.users (id, email) values ('${B}', 'b@teste.test');
    delete from privado.config where chave = 'cadastro_aberto';
    insert into auth.users (id, email, raw_app_meta_data) values
      ('${C}', 'c@teste.test', '{"empresa_id": "${empresaA}", "papel": "visualizador"}'),
      ('${D}', 'd@teste.test', '{"empresa_id": "${empresaA}", "papel": "editor", "cargo": "Analista"}');
  `);
}, 60_000);

describe("migração para empresas", () => {
  it("usuário antigo vira admin de uma empresa com os mesmos dados", async () => {
    const m = await db.query<{ papel: string }>(`select papel from public.membros where usuario_id = $1`, [A]);
    expect(m.rows).toEqual([{ papel: "admin" }]);
    const t = await db.query<{ empresa_id: string }>(`select empresa_id from public.transacoes`);
    expect(t.rows).toEqual([{ empresa_id: empresaA }]);
    const status = await db.query<{ status: string }>(`select status from public.transacoes`);
    expect(status.rows[0].status).toBe("pago");
  });

  it("usuário novo ganha empresa própria com conta e as 12 categorias", async () => {
    const r = await como(B, () => db.query<{ n: number }>(`select count(*)::int n from public.categorias`));
    expect(r.rows[0].n).toBe(12);
    const m = await db.query<{ papel: string; empresa_id: string }>(`select papel, empresa_id from public.membros where usuario_id = $1`, [B]);
    expect(m.rows[0].papel).toBe("admin");
    expect(m.rows[0].empresa_id).not.toBe(empresaA);
  });

  it("usuário criado por um admin entra na empresa dele, com o papel definido", async () => {
    const m = await db.query<{ empresa_id: string; papel: string; cargo: string }>(
      `select empresa_id, papel, cargo from public.membros where usuario_id = $1`,
      [D],
    );
    expect(m.rows).toEqual([{ empresa_id: empresaA, papel: "editor", cargo: "Analista" }]);
    const proprias = await db.query<{ n: number }>(`select count(*)::int n from public.membros where usuario_id = $1`, [C]);
    expect(proprias.rows[0].n).toBe(1); // não ganhou empresa própria
  });
});

describe("pix e notificações", () => {
  it("a chave Pix só é vista pelo dono, nem pela equipe", async () => {
    await como(A, () => db.query(`insert into public.pix_recebedor (chave, nome, cidade) values ('+5511999998888', 'A', 'Recife')`));
    const dono = await como(A, () => db.query(`select chave from public.pix_recebedor`));
    expect(dono.rows).toHaveLength(1);
    const equipe = await como(C, () => db.query(`select * from public.pix_recebedor`));
    expect(equipe.rows).toHaveLength(0);
    const outro = await como(B, () => db.query(`select * from public.pix_recebedor`));
    expect(outro.rows).toHaveLength(0);
    await expect(como(B, () => db.query(`insert into public.pix_recebedor (usuario_id, chave, nome, cidade) values ('${A}', 'x', 'B', 'X')`))).rejects.toThrow(
      /row-level security|duplicate/,
    );
  });

  it("inscrição de notificação passa para quem está logado no aparelho", async () => {
    const reg = (u: string) => como(u, () => db.query(`select public.registrar_inscricao_push('https://push.exemplo/1', 'chave-p256dh', 'auth1', 'teste')`));
    await reg(A);
    expect((await como(A, () => db.query(`select * from public.inscricoes_push`))).rows).toHaveLength(1);
    await reg(B);
    expect((await como(A, () => db.query(`select * from public.inscricoes_push`))).rows).toHaveLength(0);
    expect((await como(B, () => db.query(`select * from public.inscricoes_push`))).rows).toHaveLength(1);
    await expect(como(B, () => db.query(`insert into public.inscricoes_push (endpoint, p256dh, auth) values ('https://x', 'a', 'b')`))).rejects.toThrow();
  });

  it("dados dos avisos só saem com o segredo do cron", async () => {
    await expect(comoAnon(() => db.query(`select public.dados_avisos('errado')`))).rejects.toThrow(/não autorizado/);
    // Quem está logado nem chega a chamar: as funções do cron são só do servidor.
    await expect(como(B, () => db.query(`select public.dados_avisos('segredo-teste')`))).rejects.toThrow(/permission denied/);
    await expect(como(B, () => db.query(`select * from privado.avisos_enviados`))).rejects.toThrow(/permission denied/);
  });

  it("com o segredo certo, devolve quem tem notificação e não repete avisos", async () => {
    await db.exec(`insert into privado.config values ('hash_cron', encode(sha256(convert_to('segredo-teste', 'UTF8')), 'hex'))`);
    const r = await comoAnon(() => db.query<{ d: { usuario_id: string; inscricoes: unknown[] }[] }>(`select public.dados_avisos('segredo-teste') d`));
    expect(r.rows[0].d.map((u) => u.usuario_id)).toEqual([B]);
    const reg = () => comoAnon(() => db.query<{ r: string[] }>(`select public.registrar_avisos('segredo-teste', '${B}', array['semana:2026-12-13']) r`));
    expect((await reg()).rows[0].r).toEqual(["semana:2026-12-13"]);
    expect((await reg()).rows[0].r).toEqual([]);
  });
});

describe("isolamento entre empresas", () => {
  it("B não vê nada da empresa de A", async () => {
    const t = await como(B, () => db.query(`select * from public.transacoes`));
    expect(t.rows).toHaveLength(0);
    const e = await como(B, () => db.query(`select * from public.empresas`));
    expect(e.rows).toHaveLength(1);
    const membros = await como(B, () => db.query(`select * from public.membros`));
    expect(membros.rows).toHaveLength(1);
    const perfis = await como(B, () => db.query(`select * from public.usuarios`));
    expect(perfis.rows).toHaveLength(1);
  });

  it("B não grava dentro da empresa de A", async () => {
    await expect(como(B, () => inserirTransacao(", empresa_id", `, '${empresaA}'`))).rejects.toThrow(/row-level security/);
  });

  it("B não altera nem apaga a transação de A", async () => {
    const upd = await como(B, () => db.query(`update public.transacoes set valor_centavos = 1`));
    const del = await como(B, () => db.query(`delete from public.transacoes`));
    expect(upd.affectedRows).toBe(0);
    expect(del.affectedRows).toBe(0);
  });

  it("B não troca para a empresa de A", async () => {
    await expect(como(B, () => db.query(`select public.trocar_empresa($1)`, [empresaA]))).rejects.toThrow(/não faz parte/);
  });

  it("não deixa usar a categoria de outra empresa", async () => {
    const catA = (await db.query<{ id: string }>(`select id from public.categorias where empresa_id = $1 limit 1`, [empresaA])).rows[0].id;
    await expect(como(B, () => inserirTransacao(", categoria_id", `, '${catA}'`))).rejects.toThrow(/foreign key/);
  });

  it("responsável precisa ser membro da empresa", async () => {
    await expect(como(A, () => inserirTransacao(", responsavel_id", `, '${B}'`))).rejects.toThrow(/foreign key/);
    const ok = await como(A, () => inserirTransacao(", responsavel_id", `, '${D}'`));
    expect(ok.rows).toHaveLength(1);
  });
});

describe("papéis", () => {
  it("visualizador lê, mas não cria nem altera", async () => {
    const t = await como(C, () => db.query(`select * from public.transacoes`));
    expect(t.rows.length).toBeGreaterThan(0);
    await expect(como(C, () => inserirTransacao())).rejects.toThrow(/row-level security/);
    const upd = await como(C, () => db.query(`update public.transacoes set valor_centavos = 1`));
    expect(upd.affectedRows).toBe(0);
  });

  it("editor cria usando a categoria criada por outro membro", async () => {
    const cat = (await db.query<{ id: string }>(`select id from public.categorias where empresa_id = $1 limit 1`, [empresaA])).rows[0].id;
    const r = await como(D, () => inserirTransacao(", categoria_id, status, prioridade", `, '${cat}', 'pendente', 'alta'`));
    expect(r.rows).toHaveLength(1);
  });

  it("editor não muda papéis; admin muda", async () => {
    const porEditor = await como(D, () => db.query(`update public.membros set papel = 'admin' where usuario_id = $1`, [C]));
    expect(porEditor.affectedRows).toBe(0);
    const porAdmin = await como(A, () => db.query(`update public.membros set papel = 'editor' where usuario_id = $1`, [C]));
    expect(porAdmin.affectedRows).toBe(1);
    await como(A, () => db.query(`update public.membros set papel = 'visualizador' where usuario_id = $1`, [C]));
  });

  it("a empresa nunca fica sem administrador", async () => {
    await expect(como(A, () => db.query(`update public.membros set papel = 'editor' where usuario_id = $1`, [A]))).rejects.toThrow(
      /pelo menos um administrador/,
    );
  });

  it("admin altera nome da empresa, mas não o plano", async () => {
    const r = await como(A, () => db.query(`update public.empresas set nome = 'Atlas Engenharia' where id = $1`, [empresaA]));
    expect(r.affectedRows).toBe(1);
    await expect(como(A, () => db.query(`update public.empresas set plano_id = 'empresa' where id = $1`, [empresaA]))).rejects.toThrow(/permission denied/);
    const porEditor = await como(D, () => db.query(`update public.empresas set nome = 'X' where id = $1`, [empresaA]));
    expect(porEditor.affectedRows).toBe(0);
  });

  it("usuário não muda a própria empresa atual direto na tabela", async () => {
    await expect(como(A, () => db.query(`update public.usuarios set empresa_atual_id = null where id = $1`, [A]))).rejects.toThrow(/permission denied/);
  });
});

describe("comentários e auditoria", () => {
  it("visualizador comenta; outra empresa não vê o comentário", async () => {
    const t = (await db.query<{ id: string }>(`select id from public.transacoes where empresa_id = $1 limit 1`, [empresaA])).rows[0].id;
    await como(C, () => db.query(`insert into public.comentarios (transacao_id, texto) values ($1, 'Conferi a nota fiscal')`, [t]));
    const vistoPorA = await como(A, () => db.query(`select * from public.comentarios`));
    const vistoPorB = await como(B, () => db.query(`select * from public.comentarios`));
    expect(vistoPorA.rows).toHaveLength(1);
    expect(vistoPorB.rows).toHaveLength(0);
  });

  it("registra quem alterou o quê, só com as colunas que mudaram", async () => {
    const t = (await db.query<{ id: string }>(`select id from public.transacoes where descricao = 'Uber'`)).rows[0].id;
    await como(D, () => db.query(`update public.transacoes set status = 'aprovado', valor_centavos = 2100 where id = $1`, [t]));
    const log = await como(A, () =>
      db.query<{ usuario_id: string; acao: string; antes: Record<string, unknown>; depois: Record<string, unknown> }>(
        `select usuario_id, acao, antes, depois from public.auditoria where registro_id = $1 and acao = 'alterou'`,
        [t],
      ),
    );
    expect(log.rows).toHaveLength(1);
    expect(log.rows[0].usuario_id).toBe(D);
    expect(log.rows[0].antes).toEqual({ status: "pago", valor_centavos: 2093 });
    expect(log.rows[0].depois).toEqual({ status: "aprovado", valor_centavos: 2100 });
  });

  it("visualizador vê o histórico de lançamentos, mas não o log administrativo", async () => {
    const r = await como(C, () => db.query<{ tabela: string }>(`select distinct tabela from public.auditoria`));
    expect(r.rows.map((x) => x.tabela)).toEqual(["transacoes"]);
    const admin = await como(A, () => db.query<{ tabela: string }>(`select distinct tabela from public.auditoria order by 1`));
    expect(admin.rows.map((x) => x.tabela)).toContain("membros");
  });

  it("ninguém apaga a auditoria", async () => {
    const r = await como(A, () => db.query(`delete from public.auditoria`));
    expect(r.affectedRows).toBe(0);
  });
});

describe("valores e exclusão", () => {
  it("recusa valor zero ou negativo", async () => {
    await expect(
      como(A, () =>
        db.query(`insert into public.transacoes (tipo, valor_centavos, descricao, descricao_normalizada, chave_dedup) values ('saida', 0, 'x', 'x', 'x')`),
      ),
    ).rejects.toThrow(/check/);
  });

  it("único admin de uma empresa com equipe não pode excluir a conta", async () => {
    await db.exec(`grant delete on auth.users to authenticated;`); // a função é security definer; no Supabase o dono é postgres
    await expect(como(A, () => db.query(`select public.excluir_minha_conta()`))).rejects.toThrow(/único administrador/);
  });

  it("membro sai e os lançamentos que criou continuam na empresa", async () => {
    const antes = await db.query<{ n: number }>(`select count(*)::int n from public.transacoes where empresa_id = $1`, [empresaA]);
    await como(D, () => db.query(`select public.excluir_minha_conta()`));
    const depois = await db.query<{ n: number }>(`select count(*)::int n from public.transacoes where empresa_id = $1`, [empresaA]);
    expect(depois.rows[0].n).toBe(antes.rows[0].n);
    const resp = await db.query<{ n: number }>(`select count(*)::int n from public.transacoes where responsavel_id = $1`, [D]);
    expect(resp.rows[0].n).toBe(0);
  });

  it("conta sozinha na empresa: excluir apaga a empresa e todos os dados", async () => {
    const empresaB = (await db.query<{ id: string }>(`select empresa_atual_id id from public.usuarios where id = $1`, [B])).rows[0].id;
    await como(B, () => db.query(`select public.excluir_minha_conta()`));
    for (const t of ["empresas", "categorias", "contas"]) {
      const col = t === "empresas" ? "id" : "empresa_id";
      const r = await db.query<{ n: number }>(`select count(*)::int n from public.${t} where ${col} = $1`, [empresaB]);
      expect(r.rows[0].n).toBe(0);
    }
    const a = await db.query<{ n: number }>(`select count(*)::int n from public.categorias where empresa_id = $1`, [empresaA]);
    expect(a.rows[0].n).toBe(12);
  });
});

describe("segurança", () => {
  it("cadastro público fechado; convite de admin passa", async () => {
    await expect(db.exec(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'intruso@x.test')`)).rejects.toThrow(
      /Cadastro fechado/,
    );
    await db.exec(
      `insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000e2', 'convidado@x.test', '{"empresa_id": "${empresaA}", "papel": "visualizador"}')`,
    );
    const n = await db.query<{ n: number }>(`select count(*)::int n from auth.users where email in ('intruso@x.test', 'convidado@x.test')`);
    expect(n.rows[0].n).toBe(1);
  });

  it("limita tentativas de login por aparelho e só com o segredo", async () => {
    await db.exec(`insert into privado.config values ('hash_cron', encode(sha256(convert_to('segredo-teste', 'UTF8')), 'hex')) on conflict do nothing`);
    const espera = async () => (await comoAnon(() => db.query<{ s: number }>(`select public.login_espera('segredo-teste', 'ip-x') s`))).rows[0].s;
    for (let i = 0; i < 7; i++) await db.query(`select public.login_resultado('segredo-teste', 'ip-x', false)`);
    expect(await espera()).toBe(0);
    await db.query(`select public.login_resultado('segredo-teste', 'ip-x', false)`);
    expect(await espera()).toBeGreaterThan(800);
    expect((await db.query<{ s: number }>(`select public.login_espera('segredo-teste', 'outro-ip') s`)).rows[0].s).toBe(0);
    await db.query(`select public.login_resultado('segredo-teste', 'ip-x', true)`);
    expect(await espera()).toBe(0);
    await expect(db.query(`select public.login_espera('errado', 'ip-x')`)).rejects.toThrow(/não autorizado/);
  });
});

describe("verificação em duas etapas", () => {
  const perfisDeC = async (aal: string) => {
    await db.exec(`select set_config('request.jwt.claims', '{"aal": "${aal}"}', false)`);
    try {
      return (await como(C, () => db.query(`select id from public.usuarios`))).rows.length;
    } finally {
      await db.exec(`select set_config('request.jwt.claims', '', false)`);
    }
  };

  it("sem duas etapas ativadas, nada muda", async () => {
    expect(await perfisDeC("aal1")).toBeGreaterThan(0);
  });

  it("com duas etapas, só senha (aal1) não vê nem altera nada; com o código (aal2) vê", async () => {
    await db.exec(`insert into auth.mfa_factors values ('${C}', 'verified')`);
    try {
      expect(await perfisDeC("aal1")).toBe(0);
      expect(await perfisDeC("aal2")).toBeGreaterThan(0);
      await expect(como(C, () => db.query(`select public.excluir_minha_conta()`))).rejects.toThrow(/código de verificação/);
    } finally {
      await db.exec(`delete from auth.mfa_factors`);
    }
  });

  it("fator ainda não confirmado não bloqueia", async () => {
    await db.exec(`insert into auth.mfa_factors values ('${C}', 'unverified')`);
    try {
      expect(await perfisDeC("aal1")).toBeGreaterThan(0);
    } finally {
      await db.exec(`delete from auth.mfa_factors`);
    }
  });
});

describe("backup semanal", () => {
  it("só com o segredo, guarda todas as tabelas e não repete na mesma semana", async () => {
    await db.exec(`insert into privado.config values ('hash_cron', encode(sha256(convert_to('segredo-teste', 'UTF8')), 'hex')) on conflict do nothing`);
    await expect(comoAnon(() => db.query(`select public.backup_semanal('errado')`))).rejects.toThrow(/não autorizado/);
    const fez = async () => (await comoAnon(() => db.query<{ f: boolean }>(`select public.backup_semanal('segredo-teste') f`))).rows[0].f;
    expect(await fez()).toBe(true);
    expect(await fez()).toBe(false);
    const b = await db.query<{ n: number; tem: boolean }>(`select jsonb_array_length(dados->'transacoes') n, dados ? 'categorias' tem from privado.backups`);
    expect(b.rows[0].n).toBeGreaterThan(0);
    expect(b.rows[0].tem).toBe(true);
    await expect(como(C, () => db.query(`select * from privado.backups`))).rejects.toThrow(/permission denied/);
  });
});

describe("criar conta pelo site", () => {
  const criar = (usuario: string, senha = "senha-boa-123", segredo = "segredo-teste") =>
    comoAnon(() => db.query<{ id: string }>(`select public.criar_conta($1, $2, $3, 'Fulano') id`, [segredo, usuario, senha]));

  it("cria a conta confirmada, com empresa e categorias, e não guarda a senha em texto", async () => {
    await db.exec(`insert into privado.config values ('hash_cron', encode(sha256(convert_to('segredo-teste', 'UTF8')), 'hex')) on conflict do nothing`);
    const id = (await criar("nova.pessoa")).rows[0].id;
    const u = await db.query<{ email: string; confirmado: boolean; senha: string }>(
      `select email, email_confirmed_at is not null confirmado, encrypted_password senha from auth.users where id = $1`,
      [id],
    );
    expect(u.rows[0]).toMatchObject({ email: "nova.pessoa@meusgastos.local", confirmado: true });
    expect(u.rows[0].senha).not.toContain("senha-boa-123");
    expect((await db.query(`select 1 from auth.identities where user_id = $1`, [id])).rows).toHaveLength(1);
    const p = await db.query<{ nome: string; empresa: string | null }>(`select nome, empresa_atual_id empresa from public.usuarios where id = $1`, [id]);
    expect(p.rows[0].nome).toBe("Fulano");
    expect(p.rows[0].empresa).not.toBeNull();
    expect((await db.query(`select 1 from public.categorias where empresa_id = $1`, [p.rows[0].empresa])).rows.length).toBeGreaterThan(5);
  });

  it("recusa sem segredo, usuário repetido, reservado, inválido ou senha curta", async () => {
    await expect(criar("nova.pessoa")).rejects.toThrow(/usuario_existe/);
    await expect(criar("admin")).rejects.toThrow(/usuario_reservado/);
    await expect(criar("Com Espaço")).rejects.toThrow(/usuario_invalido/);
    await expect(criar("curta.senha", "1234567")).rejects.toThrow(/senha_invalida/);
  });

  it("sem o segredo cria a conta, mas com limite por hora", async () => {
    for (let i = 0; i < 10; i++) await criar(`sem.segredo${i}`, "senha-boa-123", "errado");
    await expect(criar("sem.segredo.demais", "senha-boa-123", "errado")).rejects.toThrow(/muitos_cadastros/);
    // Com o segredo do servidor, o limite do banco não se aplica (o site limita por aparelho).
    await expect(criar("com.segredo")).resolves.toBeTruthy();
  });

  it("a API pública continua fechada", async () => {
    await expect(db.exec(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e9', 'direto@x.test')`)).rejects.toThrow(
      /Cadastro fechado/,
    );
  });
});

describe("anexos", () => {
  const E = "00000000-0000-0000-0000-0000000000e1"; // dono de outra empresa, só dele
  const ARQ = "00000000-0000-0000-0000-0000000000f1";
  const caminho = (empresa: string, arq = ARQ) => `${empresa}/${arq}.pdf`;
  const enviar = (nome: string, tamanho = 1000) =>
    db.query(`insert into storage.objects (bucket_id, name, metadata) values ('anexos', $1, jsonb_build_object('size', $2::int))`, [nome, tamanho]);
  const registrar = (transacao: string, arquivo: string) =>
    db.query<{ id: string }>(
      `insert into public.anexos (transacao_id, nome, tipo, tamanho, caminho) values ($1, 'nota.pdf', 'application/pdf', 1000, $2) returning id`,
      [transacao, arquivo],
    );
  const contar = async (usuario: string, sql: string) => (await como(usuario, () => db.query(sql))).rows.length;
  let transacao: string;
  let empresaB: string;

  it("editor envia e todos da empresa leem; outra empresa e visualizador não mexem", async () => {
    await db.exec(`delete from auth.users where id = '${D}'; insert into auth.users (id, email, raw_app_meta_data) values
      ('${D}', 'd2@teste.test', '{"empresa_id": "${empresaA}", "papel": "editor"}')`);
    await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim') on conflict do nothing;
      insert into auth.users (id, email) values ('${E}', 'e@teste.test');
      delete from privado.config where chave = 'cadastro_aberto';`);
    empresaB = (await db.query<{ id: string }>(`select empresa_atual_id id from public.usuarios where id = $1`, [E])).rows[0].id;
    transacao = ((await como(D, () => inserirTransacao())).rows[0] as { id: string }).id;
    await como(D, () => enviar(caminho(empresaA)));
    await como(D, () => registrar(transacao, caminho(empresaA)));
    expect(await contar(C, `select 1 from public.anexos`)).toBe(1);
    expect(await contar(C, `select 1 from storage.objects`)).toBe(1);
    expect(await contar(E, `select 1 from public.anexos`)).toBe(0);
    expect(await contar(E, `select 1 from storage.objects`)).toBe(0);
    await expect(como(E, () => enviar(caminho(empresaA, E)))).rejects.toThrow(/row-level security/);
    await expect(como(C, () => enviar(caminho(empresaA, E)))).rejects.toThrow(/row-level security/);
    await expect(como(C, () => registrar(transacao, caminho(empresaA, E)))).rejects.toThrow(/row-level security/);
    expect(await contar(C, `delete from storage.objects returning 1`)).toBe(0);
    expect(await contar(E, `delete from storage.objects returning 1`)).toBe(0);
  });

  it("não aponta para arquivo nem lançamento de outra empresa, nem troca o caminho depois", async () => {
    await expect(como(E, () => registrar(transacao, caminho(empresaA, E)))).rejects.toThrow(/anexos_onde_esta/);
    await expect(como(E, () => registrar(transacao, caminho(empresaB, E)))).rejects.toThrow(/anexos_transacao_fk/);
    await expect(como(D, () => db.query(`update public.anexos set caminho = 'x'`))).rejects.toThrow(/permission denied/);
    await expect(como(D, () => enviar(`${empresaA}/../${empresaB}/x.pdf`))).rejects.toThrow(/row-level security/);
  });

  it("excluir o lançamento guarda o documento, e desfazer devolve o anexo", async () => {
    await como(D, () => db.query(`delete from public.transacoes where id = $1`, [transacao]));
    const solto = await como(D, () => db.query<{ t: string | null }>(`select transacao_id t from public.anexos`));
    expect(solto.rows).toEqual([{ t: null }]);
    await como(D, () => inserirTransacao(", id", `, '${transacao}'`));
    const volta = await como(D, () => db.query<{ t: string | null }>(`select transacao_id t from public.anexos`));
    expect(volta.rows).toEqual([{ t: transacao }]);
  });

  it("respeita o limite de espaço da empresa", async () => {
    await db.exec(`insert into storage.objects (bucket_id, name, metadata) values ('anexos', '${empresaA}/grande.pdf', '{"size": 524288000}')`);
    await expect(como(D, () => enviar(caminho(empresaA, D)))).rejects.toThrow(/row-level security/);
    await db.exec(`delete from storage.objects where name like '%grande.pdf'`);
    await como(D, () => enviar(caminho(empresaA, D)));
  });

  it("ao excluir a conta, lista só os arquivos das empresas que são só dela", async () => {
    await como(E, () => enviar(caminho(empresaB)));
    const r = await como(E, () => db.query<{ n: string }>(`select public.arquivos_da_minha_conta() n`));
    expect(r.rows).toEqual([{ n: caminho(empresaB) }]);
    await expect(como(A, () => db.query(`select public.arquivos_da_minha_conta()`))).rejects.toThrow(/único administrador/);
    expect((await como(D, () => db.query(`select public.arquivos_da_minha_conta()`))).rows).toEqual([]);
  });
});

describe("saldo por conta e conciliação", () => {
  const E = "00000000-0000-0000-0000-0000000000e1"; // dono de outra empresa
  let conta: string;
  let outra: string;
  let extrato: string;
  const um = async (sql: string, p: unknown[] = [], quem = D) => (await como(quem, () => db.query<Record<string, unknown>>(sql, p))).rows[0];
  const lancar = async (tipo: string, valor: number, data: string | null, extra: Record<string, string> = {}) => {
    const cols = { tipo, valor_centavos: String(valor), data, conta_id: conta, descricao: "x", descricao_normalizada: "x", chave_dedup: "x", ...extra };
    const k = Object.keys(cols);
    return (await um(`insert into public.transacoes (${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(cols))).id as string;
  };
  const item = async (data: string, valor: number, chave: string) =>
    (
      await um(
        `insert into public.extrato_itens (extrato_id, conta_id, data, valor_centavos, descricao, chave) values ($1, $2, $3, $4, 'PIX', $5) returning id`,
        [extrato, conta, data, valor, chave],
      )
    ).id as string;
  const saldo = (c = conta) => um(`select * from public.saldos_das_contas('2026-12-20') where conta_id = $1`, [c]);
  const conciliar = (pares: { item: string; transacao: string }[], quem = D) =>
    como(quem, () => db.query<{ n: number }>(`select public.conciliar($1::jsonb) n`, [JSON.stringify(pares)]));

  it("soma só o que foi pago, até hoje e desde o saldo inicial; transferência mexe nas duas contas", async () => {
    conta = (await um(`insert into public.contas (nome, saldo_inicial_centavos, saldo_inicial_data) values ('Itaú', 10000, '2026-12-01') returning id`))
      .id as string;
    outra = (await um(`insert into public.contas (nome) values ('Caixa') returning id`)).id as string;
    await lancar("saida", 9999, "2026-11-30"); // antes do saldo inicial
    await lancar("saida", 9999, "2026-12-21"); // ainda não aconteceu
    await lancar("saida", 9999, "2026-12-05", { status: "pendente" });
    await lancar("saida", 9999, "2026-12-05", { status: "cancelado" });
    await lancar("saida", 9999, null);
    await lancar("entrada", 5000, "2026-12-01");
    await lancar("saida", 2000, "2026-12-05");
    await lancar("investimento", 1000, "2026-12-06");
    await lancar("transferencia", 3000, "2026-12-07", { conta_destino_id: outra });
    expect(await saldo()).toMatchObject({ saldo: 9000, movimentos: 4, banco_saldo: null, a_conferir: 0 });
    expect(await saldo(outra)).toMatchObject({ saldo: 3000 });
  });

  it("compara com o saldo do banco no dia dele", async () => {
    extrato = (
      await um(
        `insert into public.extratos (conta_id, nome_arquivo, inicio, fim, saldo_centavos, saldo_data)
         values ($1, 'e.ofx', '2026-12-01', '2026-12-06', 12000, '2026-12-06') returning id`,
        [conta],
      )
    ).id as string;
    await item("2026-12-05", -2000, "a");
    expect(await saldo()).toMatchObject({ banco_saldo: 12000, saldo_no_dia_do_banco: 12000, a_conferir: 1 });
  });

  it("liga só com a mesma conta e o mesmo valor, tudo ou nada", async () => {
    const certo = (await um(`select id from public.transacoes where conta_id = $1 and valor_centavos = 2000`, [conta])).id as string;
    const errado = await lancar("saida", 2001, "2026-12-05");
    const i = (await um(`select id from public.extrato_itens where chave = 'a'`)).id as string;
    const j = await item("2026-12-06", -2000, "b");
    const par = (it: string, transacao: string) => ({ item: it, transacao });
    await expect(conciliar([par(i, errado)])).rejects.toThrow(/mudou enquanto/);
    await expect(conciliar([par(i, certo), par(j, errado)])).rejects.toThrow(/mudou enquanto/);
    await expect(conciliar([par(i, certo), par(j, certo)])).rejects.toThrow();
    expect(await saldo()).toMatchObject({ a_conferir: 2 });
    expect((await conciliar([par(i, certo)])).rows[0].n).toBe(1);
    expect(await saldo()).toMatchObject({ a_conferir: 1 });
    await expect(conciliar([par(j, certo)])).rejects.toThrow(/extrato_itens_transacao/);
  });

  it("conta em aberto vira paga na data do banco; excluir o lançamento devolve o item", async () => {
    const aberta = await lancar("saida", 2000, "2026-11-20", { status: "aprovado", vencimento: "2026-12-06" });
    const j = (await um(`select id from public.extrato_itens where chave = 'b'`)).id as string;
    await conciliar([{ item: j, transacao: aberta }]);
    expect(await um(`select status, data::text from public.transacoes where id = $1`, [aberta])).toEqual({ status: "pago", data: "2026-12-06" });
    await como(D, () => db.query(`delete from public.transacoes where id = $1`, [aberta]));
    expect(await um(`select transacao_id, ignorado from public.extrato_itens where id = $1`, [j])).toEqual({ transacao_id: null, ignorado: false });
  });

  it("o mesmo item não entra duas vezes e o que veio do banco não muda", async () => {
    await expect(item("2026-12-05", -2000, "a")).rejects.toThrow(/extrato_itens_chave/);
    await expect(um(`update public.extrato_itens set valor_centavos = 1 returning id`)).rejects.toThrow(/permission denied/);
    await expect(um(`update public.extratos set saldo_centavos = 1 returning id`)).rejects.toThrow(/permission denied/);
  });

  it("visualizador só lê; outra empresa não vê nem liga nada", async () => {
    const j = (await um(`select id from public.extrato_itens where chave = 'b'`)).id as string;
    const t = await lancar("saida", 2000, "2026-12-06");
    expect((await como(C, () => db.query(`select 1 from public.extrato_itens`))).rows).toHaveLength(2);
    await expect(conciliar([{ item: j, transacao: t }], C)).rejects.toThrow(/mudou enquanto/);
    expect((await como(C, () => db.query(`delete from public.extratos returning id`))).rows).toHaveLength(0);
    expect((await como(E, () => db.query(`select 1 from public.extratos`))).rows).toHaveLength(0);
    expect((await como(E, () => db.query(`select 1 from public.saldos_das_contas('2026-12-20') where conta_id = $1`, [conta]))).rows).toHaveLength(0);
    await expect(conciliar([{ item: j, transacao: t }], E)).rejects.toThrow(/mudou enquanto/);
    await expect(
      um(`insert into public.extratos (conta_id, nome_arquivo, inicio, fim) values ($1, 'x', '2026-12-01', '2026-12-02') returning id`, [conta], E),
    ).rejects.toThrow(/extratos_conta_fk/);
    await expect(comoAnon(() => db.query(`select public.conciliar('[]')`))).rejects.toThrow(/permission denied/);
  });
});
