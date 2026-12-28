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
              values ('saida', 2450, '2026-12-04', 'Uber', 'uber', 'x')`),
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
    const reg = (u: string) =>
      como(u, () => db.query(`select public.registrar_inscricao_push('https://fcm.googleapis.com/fcm/send/1', 'chave-p256dh', 'auth1', 'teste')`));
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
    expect(upd.affectedRows).toBe(0);
    await expect(como(B, () => db.query(`delete from public.transacoes`))).rejects.toThrow(/permission denied/);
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
  it("editor comenta; visualizador só lê; outra empresa não vê o comentário", async () => {
    const t = (await db.query<{ id: string }>(`select id from public.transacoes where empresa_id = $1 limit 1`, [empresaA])).rows[0].id;
    const comentar = () => db.query(`insert into public.comentarios (transacao_id, texto) values ($1, 'Conferi a nota fiscal')`, [t]);
    await como(D, comentar);
    await expect(como(C, comentar)).rejects.toThrow(/row-level security/);
    expect((await como(C, () => db.query(`delete from public.comentarios`))).affectedRows).toBe(0);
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
    expect(log.rows[0].antes).toEqual({ status: "pago", valor_centavos: 2450 });
    expect(log.rows[0].depois).toEqual({ status: "aprovado", valor_centavos: 2100 });
  });

  it("visualizador vê o histórico de lançamentos, mas não o log administrativo", async () => {
    const r = await como(C, () => db.query<{ tabela: string }>(`select distinct tabela from public.auditoria`));
    expect(r.rows.map((x) => x.tabela)).toEqual(["transacoes"]);
    const admin = await como(A, () => db.query<{ tabela: string }>(`select distinct tabela from public.auditoria order by 1`));
    expect(admin.rows.map((x) => x.tabela)).toContain("membros");
  });

  it("ninguém apaga a auditoria", async () => {
    await expect(como(A, () => db.query(`delete from public.auditoria`))).rejects.toThrow(/permission denied/);
    await expect(como(A, () => db.query(`update public.auditoria set antes = null`))).rejects.toThrow(/permission denied/);
    await expect(
      como(A, () => db.query(`insert into public.auditoria (empresa_id, tabela, acao) values ($1, 'transacoes', 'criou')`, [empresaA])),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query(`update public.auditoria set antes = null`)).rejects.toThrow(/não pode ser mudado/);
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

describe("adicionar pessoa à equipe", () => {
  const adicionar = (quem: string, usuario: string, papel = "visualizador", senha = "senha-boa-123") =>
    como(quem, () =>
      db.query<{ id: string }>(`select public.criar_membro($1, $2, 'Pessoa Nova', $3::public.papel_membro, 'Analista') id`, [usuario, senha, papel]),
    );

  it("o administrador cria a conta já dentro da empresa, com o perfil escolhido", async () => {
    await expect(adicionar(A, "colega.novo")).rejects.toThrow(/limite_do_plano/);
    await db.query(`update public.empresas set plano_id = 'equipe' where id = $1`, [empresaA]);
    const id = (await adicionar(A, "colega.novo", "editor")).rows[0].id;
    const m = await db.query(`select empresa_id, papel, cargo from public.membros where usuario_id = $1`, [id]);
    expect(m.rows).toEqual([{ empresa_id: empresaA, papel: "editor", cargo: "Analista" }]);
  });

  it("financeiro e consulta não criam contas, e os dados são conferidos", async () => {
    await expect(adicionar(D, "intruso.um")).rejects.toThrow(/sem_permissao/);
    await expect(adicionar(C, "intruso.dois", "admin")).rejects.toThrow(/sem_permissao/);
    await expect(adicionar(A, "colega.novo")).rejects.toThrow(/usuario_existe/);
    await expect(adicionar(A, "Com Espaço")).rejects.toThrow(/usuario_invalido/);
    await expect(adicionar(A, "senha.curta", "editor", "123456789")).rejects.toThrow(/senha_invalida/);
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

  it("cancelar o lançamento guarda o documento, e desfazer volta tudo ao que era", async () => {
    await expect(como(D, () => db.query(`delete from public.transacoes where id = $1`, [transacao]))).rejects.toThrow(/permission denied/);
    await como(D, () => db.query(`update public.transacoes set status = 'cancelado' where id = $1`, [transacao]));
    const reabrir = () => db.query<{ n: number }>(`select public.reabrir_lancamentos(array[$1]::uuid[]) n`, [transacao]);
    expect((await como(C, reabrir)).rows[0].n).toBe(0);
    expect((await como(D, reabrir)).rows[0].n).toBe(1);
    expect((await db.query(`select status, status_antes from public.transacoes where id = $1`, [transacao])).rows).toEqual([
      { status: "pago", status_antes: null },
    ]);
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
      await db.query<{ id: string }>(
        `insert into public.extrato_itens (empresa_id, extrato_id, conta_id, data, valor_centavos, descricao, chave)
         values ($1, $2, $3, $4, $5, 'PIX', $6) returning id`,
        [empresaA, extrato, conta, data, valor, chave],
      )
    ).rows[0].id;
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
      await db.query<{ id: string }>(
        `insert into public.extratos (empresa_id, conta_id, nome_arquivo, inicio, fim, saldo_centavos, saldo_data)
         values ($1, $2, 'e.ofx', '2026-12-01', '2026-12-06', 12000, '2026-12-06') returning id`,
        [empresaA, conta],
      )
    ).rows[0].id;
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

  it("compra do cartão anotada na conta corrente passa para o cartão ao confirmar, e volta ao separar", async () => {
    const cartao = (await um(`insert into public.contas (nome, tipo) values ('Cartão', 'cartao') returning id`)).id as string;
    const ex = (
      await db.query<{ id: string }>(
        `insert into public.extratos (empresa_id, conta_id, nome_arquivo, inicio, fim) values ($1, $2, 'c.ofx', '2026-12-01', '2026-12-20') returning id`,
        [empresaA, cartao],
      )
    ).rows[0].id;
    const compra = async (valor: number, chave: string) =>
      (
        await db.query<{ id: string }>(
          `insert into public.extrato_itens (empresa_id, extrato_id, conta_id, data, valor_centavos, descricao, chave) values ($1, $2, $3, '2026-12-08', $4, 'LOJA', $5) returning id`,
          [empresaA, ex, cartao, valor, chave],
        )
      ).rows[0].id;
    const dele = (id: string) => um(`select conta_id, valor_centavos::int v, status, data::text from public.transacoes where id = $1`, [id]);
    const i = await compra(-4321, "cc1");
    const t = await lancar("saida", 4321, "2026-12-08");
    await conciliar([{ item: i, transacao: t }]);
    expect(await dele(t)).toEqual({ conta_id: cartao, v: 4321, status: "pago", data: "2026-12-08" });
    await um(`update public.extrato_itens set transacao_id = null where id = $1 returning id`, [i]);
    expect((await dele(t)).conta_id).toBe(conta);
    // Mudar a conta à mão depois de confirmar vale mais do que a de antes.
    await conciliar([{ item: i, transacao: t }]);
    await um(`update public.transacoes set conta_id = $2 where id = $1 returning id`, [t, outra]);
    expect((await dele(t)).conta_id).toBe(outra);
    expect((await um(`select transacao_id from public.extrato_itens where id = $1`, [i])).transacao_id).toBeNull();

    // Valor diferente, entrada, conta em aberto ou já confirmada por outro banco: nada muda de conta.
    const j = await compra(-777, "cc2");
    for (const id of [
      await lancar("saida", 778, "2026-12-08"),
      await lancar("entrada", 777, "2026-12-08"),
      await lancar("saida", 777, "2026-12-08", { status: "aprovado" }),
    ]) {
      await expect(conciliar([{ item: j, transacao: id }])).rejects.toThrow(/mudou enquanto/);
      expect((await dele(id)).conta_id).toBe(conta);
    }
    const ligada = await lancar("saida", 777, "2026-12-08");
    const k = await item("2026-12-08", -777, "cc3");
    await conciliar([{ item: k, transacao: ligada }]);
    await expect(conciliar([{ item: j, transacao: ligada }])).rejects.toThrow(/mudou enquanto/);
    await db.query(`delete from public.extrato_itens where id = any($1)`, [[i, j, k]]);
    await db.query(`delete from public.extratos where id = $1`, [ex]);
    await db.query(`delete from public.transacoes where valor_centavos in (777, 778, 4321)`);
    await db.query(`delete from public.contas where id = $1`, [cartao]);
  });

  it("conta em aberto vira paga na data do banco; separar devolve a situação de antes; cancelar solta o item", async () => {
    const aberta = await lancar("saida", 2000, "2026-11-20", { status: "aprovado", vencimento: "2026-12-06" });
    const j = (await um(`select id from public.extrato_itens where chave = 'b'`)).id as string;
    const estado = () => um(`select status, data::text, conferido from public.transacoes where id = $1`, [aberta]);
    const separar = () => um(`update public.extrato_itens set transacao_id = null where id = $1 returning id`, [j]);
    await conciliar([{ item: j, transacao: aberta }]);
    expect(await estado()).toEqual({ status: "pago", data: "2026-12-06", conferido: true });
    await separar();
    expect(await estado()).toEqual({ status: "aprovado", data: "2026-11-20", conferido: false });
    // Já pago e já conferido à mão: separar não desmarca o que a pessoa conferiu.
    await um(`update public.transacoes set status = 'pago', data = '2026-12-06', conferido = true where id = $1 returning id`, [aberta]);
    await conciliar([{ item: j, transacao: aberta }]);
    await separar();
    expect(await estado()).toEqual({ status: "pago", data: "2026-12-06", conferido: true });
    await um(`update public.transacoes set status = 'aprovado', data = '2026-11-20', conferido = false where id = $1 returning id`, [aberta]);
    await conciliar([{ item: j, transacao: aberta }]);
    await um(`update public.transacoes set status = 'cancelado' where id = $1 returning id`, [aberta]);
    expect(await um(`select status, status_antes from public.transacoes where id = $1`, [aberta])).toEqual({ status: "cancelado", status_antes: "pago" });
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
    await expect(como(D, () => db.query(`delete from public.extratos`))).rejects.toThrow(/permission denied/);
    expect((await como(E, () => db.query(`select 1 from public.extratos`))).rows).toHaveLength(0);
    expect((await como(E, () => db.query(`select 1 from public.saldos_das_contas('2026-12-20') where conta_id = $1`, [conta]))).rows).toHaveLength(0);
    await expect(conciliar([{ item: j, transacao: t }], E)).rejects.toThrow(/mudou enquanto/);
    await expect(
      um(`insert into public.extratos (conta_id, nome_arquivo, inicio, fim) values ($1, 'x', '2026-12-01', '2026-12-02') returning id`, [conta], E),
    ).rejects.toThrow(/permission denied/);
    await expect(comoAnon(() => db.query(`select public.conciliar('[]')`))).rejects.toThrow(/permission denied/);
  });
});

describe("importação de planilha em lotes", () => {
  const IMP = "aaaaaaaa-0000-4000-8000-000000000001";
  const LOTE = "aaaaaaaa-0000-4000-8000-0000000000b1";
  const gravar = (quem: string) =>
    como(quem, () =>
      db.query(
        `insert into transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup, origem, importacao_id, envio_id)
         select 'saida', 100 + n, '2026-12-05', 'Linha ' || n, 'linha ' || n, 'lote' || n, 'planilha', $1, case when n = 1 then $2::uuid end
         from generate_series(1, 20) n returning id`,
        [IMP, LOTE],
      ),
    );

  it("o código vem do navegador, e o mesmo lote não entra duas vezes nem pela metade", async () => {
    await como(A, () => db.query(`insert into importacoes (id, tipo, status) values ($1, 'planilha', 'processando')`, [IMP]));
    expect((await gravar(A)).rows).toHaveLength(20);
    await expect(gravar(A)).rejects.toThrow(/transacoes_envio_unico/);
    const { rows } = await como(A, () => db.query(`select id from transacoes where importacao_id = $1`, [IMP]));
    expect(rows).toHaveLength(20);
  });

  it("outra empresa não grava na importação de alguém", async () => {
    await expect(gravar(B)).rejects.toThrow(/row-level security|transacoes_importacao_fk/);
  });
});

describe("importação de extratos", () => {
  const E = "00000000-0000-0000-0000-0000000000e1";
  let conta: string;
  type Item = { data: string; valor: number; descricao: string; base: string; externo_id?: string };
  const it1 = (descricao = "Padaria", externo_id?: string, valor = -1500): Item => ({
    data: "2026-12-10",
    valor,
    descricao,
    base: `2026-12-10|${valor}|${descricao.toLowerCase()}`,
    externo_id,
  });
  const importar = async (itens: Item[], extra: Record<string, unknown> = {}, quem = D) => {
    const p = {
      conta_id: conta,
      origem: "csv",
      nome_arquivo: "x.csv",
      inicio: "2026-12-10",
      fim: "2026-12-10",
      iniciada_em: "2026-12-10T10:00:00Z",
      itens,
      ...extra,
    };
    const r = await como(quem, () =>
      db.query<{ r: { extrato: string; importadas: number; ignoradas: number } }>(`select public.importar_extrato($1::jsonb) r`, [JSON.stringify(p)]),
    );
    return r.rows[0].r;
  };
  const total = async () =>
    (await db.query<{ n: number }>(`select count(*)::int n from public.extrato_itens where conta_id = $1 and not cancelado`, [conta])).rows[0].n;

  it("reimportar não duplica, e duas transações iguais no mesmo dia continuam duas", async () => {
    conta = (await como(D, () => db.query<{ id: string }>(`insert into public.contas (nome) values ('Importação') returning id`))).rows[0].id;
    expect(await importar([it1(), it1(), it1("Mercado")])).toMatchObject({ importadas: 3, ignoradas: 0 });
    expect(await importar([it1(), it1(), it1("Mercado")])).toMatchObject({ importadas: 0, ignoradas: 3 });
    expect(await importar([it1(), it1(), it1()])).toMatchObject({ importadas: 1, ignoradas: 2 });
    expect(await total()).toBe(4);
  });

  it("o código do provedor separa transações iguais e casa com o que já veio de arquivo", async () => {
    // As três padarias vieram de arquivo, sem código: as do provedor são as mesmas.
    expect(await importar([it1("Padaria", "a"), it1("Padaria", "b")])).toMatchObject({ importadas: 0, ignoradas: 2 });
    expect(await importar([it1("Padaria", "b"), it1("Padaria", "a")])).toMatchObject({ importadas: 0, ignoradas: 2 });
    // c ocupa a terceira; d é nova de verdade, mesmo vindo sozinha.
    expect(await importar([it1("Padaria", "c")])).toMatchObject({ importadas: 0, ignoradas: 1 });
    expect(await importar([it1("Padaria", "d")])).toMatchObject({ importadas: 1, ignoradas: 0 });
    expect(await total()).toBe(5);
  });

  it("cancelar tira os itens das pendências e importar de novo traz de volta, sem duplicar", async () => {
    const novo = await importar([it1("Farmácia")]);
    const pendencias = async () =>
      (await como(D, () => db.query<{ n: number }>(`select a_conferir::int n from public.saldos_das_contas('2026-12-20') where conta_id = $1`, [conta])))
        .rows[0].n;
    expect(await pendencias()).toBe(6);
    const cancelar = (quem: string) => como(quem, () => db.query(`select public.cancelar_extrato($1)`, [novo.extrato]));
    await expect(cancelar(C)).rejects.toThrow(/não autorizado/);
    await expect(cancelar(E)).rejects.toThrow(/não encontrado/);
    await cancelar(D);
    expect(await pendencias()).toBe(5);
    expect(await importar([it1("Farmácia")])).toMatchObject({ importadas: 1, ignoradas: 0 });
    expect(await pendencias()).toBe(6);
  });

  it("o histórico guarda quantidades e erros, e ninguém o altera", async () => {
    await importar([it1()], { com_erro: 2, erros: [{ linha: 3, motivo: "Data inválida" }] });
    await como(D, () => db.query(`select public.registrar_falha_sincronizacao($1, null, 'simulado', now(), 'Fora do ar')`, [conta]));
    const h = await como(C, () =>
      db.query(
        `select origem, situacao, importadas, ignoradas, com_erro from public.sincronizacoes where conta_id = $1 order by terminada_em desc, com_erro limit 2`,
        [conta],
      ),
    );
    expect(h.rows).toEqual([
      { origem: "simulado", situacao: "falhou", importadas: 0, ignoradas: 0, com_erro: 0 },
      { origem: "csv", situacao: "com_erros", importadas: 0, ignoradas: 1, com_erro: 2 },
    ]);
    await expect(como(D, () => db.query(`update public.sincronizacoes set importadas = 9`))).rejects.toThrow(/permission denied/);
    await expect(como(D, () => db.query(`delete from public.sincronizacoes`))).rejects.toThrow(/permission denied/);
  });

  it("lançar sozinho: quem edita liga na conexão da sua empresa, e mais ninguém", async () => {
    const [{ id }] = (
      await como(D, () =>
        db.query<{ id: string }>(`insert into public.conexoes_bancarias (provedor, instituicao, externo_id) values ('pluggy', 'X', 'x') returning id`),
      )
    ).rows;
    const ligar = (quem: string) =>
      como(quem, () => db.query(`update public.conexoes_bancarias set lancar_desde = '2026-12-26' where id = $1 returning id`, [id])).then(
        (r) => r.rows.length,
      );
    expect([await ligar(C), await ligar(E), await ligar(D)]).toEqual([0, 0, 1]);
  });

  it("consulta e outra empresa não importam nem registram falha", async () => {
    await expect(importar([it1()], {}, C)).rejects.toThrow(/não autorizado/);
    await expect(importar([it1()], {}, E)).rejects.toThrow(/Conta não encontrada/);
    await expect(como(C, () => db.query(`select public.registrar_falha_sincronizacao($1, null, 'ofx', now(), 'x')`, [conta]))).rejects.toThrow(
      /não autorizado/,
    );
    await expect(comoAnon(() => db.query(`select public.importar_extrato('{}')`))).rejects.toThrow(/permission denied/);
  });
});

describe("perfil de consulta: nenhuma gravação pela API", () => {
  it("não cria nem altera nada em nenhuma tabela de dados", async () => {
    const tabelas = (
      await db.query<{ t: string }>(
        `select c.table_name t from information_schema.columns c join pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
         where c.table_schema = 'public' and c.column_name = 'empresa_id' order by 1`,
      )
    ).rows.map((x) => x.t);
    expect(tabelas).toEqual(expect.arrayContaining(["titulares", "conexoes_bancarias", "sincronizacoes", "conciliacao_rejeicoes", "anexos"]));
    for (const t of tabelas) {
      // Inserir a própria linha de volta, alterar e apagar: recusado ou sem efeito, nunca aplicado.
      const antes = (await db.query(`select * from public.${t} order by 1`)).rows;
      for (const sql of [
        `insert into public.${t} select * from public.${t} limit 1`,
        `insert into public.${t} (empresa_id) values ('${empresaA}')`,
        `update public.${t} set empresa_id = empresa_id`,
        `delete from public.${t}`,
      ]) {
        const n = await como(C, () => db.query(sql)).then(
          (r) => r.affectedRows ?? 0,
          () => 0,
        );
        expect(n, `${t}: ${sql}`).toBe(0);
      }
      expect((await db.query(`select * from public.${t} order by 1`)).rows, t).toEqual(antes);
    }
  });
});

describe("cadastros, conferência e documentos", () => {
  const E = "00000000-0000-0000-0000-0000000000e1";
  const um = async (sql: string, p: unknown[] = [], quem = D) => (await como(quem, () => db.query<Record<string, unknown>>(sql, p))).rows[0];

  it("titular com documento conforme o tipo, sem repetir, e conta só de titular da mesma empresa", async () => {
    const pj = (await um(`insert into public.titulares (nome, tipo, documento) values ('Empresa Um', 'pj', '11222333000181') returning id`)).id;
    await expect(um(`insert into public.titulares (nome, tipo, documento) values ('Outra', 'pf', '11222333000181') returning id`)).rejects.toThrow(
      /titulares_documento/,
    );
    await expect(um(`insert into public.titulares (nome, tipo, documento) values ('Outra', 'pj', '11222333000181') returning id`)).rejects.toThrow(
      /titulares_documento_key/,
    );
    await expect(um(`insert into public.contas (nome, titular_id) values ('x', $1) returning id`, [pj], E)).rejects.toThrow(/contas_titular_fk/);
    expect(await um(`insert into public.contas (nome, titular_id) values ('Da Empresa Um', $1) returning titular_id`, [pj])).toEqual({ titular_id: pj });
    expect((await como(E, () => db.query(`select 1 from public.titulares`))).rows).toHaveLength(0);
  });

  it("mudar o valor ou a conta tira a marca de conferido; mudar a descrição, não", async () => {
    const t = ((await como(D, () => inserirTransacao(", conferido", ", true"))).rows[0] as { id: string }).id;
    expect(await um(`update public.transacoes set descricao = 'y' where id = $1 returning conferido`, [t])).toEqual({ conferido: true });
    expect(await um(`update public.transacoes set valor_centavos = 101 where id = $1 returning conferido`, [t])).toEqual({ conferido: false });
    const log = await um(
      `select usuario_id, antes ->> 'conferido' de, depois ->> 'conferido' para from public.auditoria
      where registro_id = $1 and acao = 'alterou' order by id desc limit 1`,
      [t],
    );
    expect(log).toEqual({ usuario_id: D, de: "true", para: "false" });
  });

  it("documento fica em um registro só, da mesma empresa, e some para outra empresa", async () => {
    const titular = (await um(`select id from public.titulares limit 1`)).id;
    const conta = (await um(`select id from public.contas limit 1`)).id;
    const anexar = (cols: string, valores: string, empresa = empresaA, quem = D) =>
      um(
        `insert into public.anexos (nome, tipo, tamanho, caminho, ${cols}) values ('c.pdf', 'application/pdf', 10, '${empresa}/' || gen_random_uuid() || '.pdf', ${valores}) returning id`,
        [],
        quem,
      );
    await anexar("titular_id, categoria", `'${titular}', 'extrato'`);
    await expect(anexar("titular_id, conta_id", `'${titular}', '${conta}'`)).rejects.toThrow(/anexos_um_registro/);
    const empresaE = (await db.query<{ id: string }>(`select empresa_atual_id id from public.usuarios where id = $1`, [E])).rows[0].id;
    await expect(anexar("titular_id", `'${titular}'`, empresaE, E)).rejects.toThrow(/anexos_titular_fk/);
    await expect(anexar("titular_id", `'${titular}'`, empresaA, C)).rejects.toThrow(/row-level security/);
  });

  it("sugestão recusada fica gravada, uma vez só, dentro da empresa", async () => {
    const i = (await um(`select id from public.extrato_itens where transacao_id is null limit 1`)).id;
    const t = (await um(`select id from public.transacoes limit 1`)).id;
    const recusar = (quem = D) => um(`insert into public.conciliacao_rejeicoes (item_id, transacao_id) values ($1, $2) returning id`, [i, t], quem);
    await recusar();
    await expect(recusar()).rejects.toThrow(/rejeicoes_par/);
    await expect(recusar(C)).rejects.toThrow(/row-level security/);
    await expect(recusar(E)).rejects.toThrow(/rejeicoes_(item|transacao)_fk|rejeicoes_par/);
  });
});

describe("proteções da auditoria", () => {
  it("tentativas: contam antes da senha, por aparelho e por conta, e só com o segredo", async () => {
    await db.exec(`insert into privado.config values ('hash_cron', encode(sha256(convert_to('segredo-teste', 'UTF8')), 'hex')) on conflict do nothing`);
    const tentar = async (aparelho: string, conta: string) =>
      (await comoAnon(() => db.query<{ s: number }>(`select public.login_tentar('segredo-teste', array[$1, $2], array[3, 5]) s`, [aparelho, conta]))).rows[0].s;
    for (let i = 0; i < 3; i++) expect(await tentar("ap1", "vitima")).toBe(0);
    expect(await tentar("ap1", "vitima")).toBeGreaterThan(800);
    // Outro aparelho: sobram só duas tentativas contra a mesma conta.
    expect(await tentar("ap2", "vitima")).toBe(0);
    expect(await tentar("ap3", "vitima")).toBe(0);
    expect(await tentar("ap4", "vitima")).toBeGreaterThan(800);
    // Acertar a própria conta não devolve os palpites já gastos pelo aparelho.
    expect(await tentar("ap2", "minha")).toBe(0);
    await comoAnon(() => db.query(`select public.login_acertou('segredo-teste', 'ap2', 'minha')`));
    const n = await db.query(`select 1 from privado.tentativas_login where chave = 'ap2'`);
    expect(n.rows).toHaveLength(1);
    await expect(comoAnon(() => db.query(`select public.login_tentar('errado', array['x'], array[1])`))).rejects.toThrow(/não autorizado/);
    await expect(comoAnon(() => db.query(`select public.login_acertou('errado', 'ap1', 'vitima')`))).rejects.toThrow(/não autorizado/);
  });

  it("cadastro direto no banco: recusa senha óbvia e limita perguntar quais usuários existem", async () => {
    await db.exec(`delete from privado.cadastros_sem_segredo`);
    const criar = (usuario: string, senha: string) =>
      comoAnon(() => db.query<{ id: string | null }>(`select public.criar_conta('', $1, $2, 'X') id`, [usuario, senha]));
    for (const ruim of ["12345678", "aaaaaaaa", "xfulano.novox"]) await expect(criar("fulano.novo", ruim)).rejects.toThrow(/senha_fraca/);
    expect((await criar("fulano.novo", "banana-azul-77")).rows[0].id).toBeTruthy();
    for (let i = 0; i < 29; i++) expect((await criar("fulano.novo", "banana-azul-77")).rows[0].id).toBeNull();
    await expect(criar("fulano.novo", "banana-azul-77")).rejects.toThrow(/muitos_cadastros/);
    await db.exec(`delete from privado.cadastros_sem_segredo`);
  });

  it("administrador não troca quem é o membro, só papel e cargo", async () => {
    await expect(
      como(A, () => db.query(`update public.membros set usuario_id = '${B}' where usuario_id = '${C}' and empresa_id = '${empresaA}'`)),
    ).rejects.toThrow(/permission denied/);
    const r = await como(A, () =>
      db.query(`update public.membros set cargo = 'Contadora' where usuario_id = '${C}' and empresa_id = '${empresaA}' returning cargo`),
    );
    expect(r.rows).toEqual([{ cargo: "Contadora" }]);
  });

  it("ninguém registra em nome de outra pessoa nem troca o autor depois", async () => {
    const novo = await como(D, () => inserirTransacao(", usuario_id", `, '${A}'`));
    const { id } = novo.rows[0] as { id: string };
    const autor = async () => (await db.query<{ u: string | null }>(`select usuario_id u from public.transacoes where id = '${id}'`)).rows[0].u;
    expect(await autor()).toBe(D);
    // Editar o lançamento de um colega continua permitido, mas o autor não muda.
    const r = await como(A, () => db.query(`update public.transacoes set descricao = 'editado', usuario_id = '${A}' where id = '${id}' returning descricao`));
    expect(r.rows).toEqual([{ descricao: "editado" }]);
    expect(await autor()).toBe(D);
    await como(D, () => db.query(`update public.transacoes set usuario_id = null where id = '${id}'`));
    expect(await autor()).toBe(D);
    await db.exec(`delete from public.transacoes where id = '${id}'`);
  });

  it("toda tabela com autor tem a proteção (ou uma regra própria)", async () => {
    const r = await db.query<{ t: string }>(`
      select c.table_name t from information_schema.columns c
      where c.table_schema = 'public' and c.column_name = 'usuario_id'
        and not exists (select 1 from pg_trigger g where g.tgname = 'autor_verdadeiro' and g.tgrelid = format('public.%I', c.table_name)::regclass)
      order by 1`);
    expect(r.rows.map((l) => l.t)).toEqual(["auditoria", "inscricoes_push", "membros", "pix_recebedor"]);
  });

  describe("limites de uso e de valor", () => {
    const E = "00000000-0000-0000-0000-0000000000f1";
    beforeAll(async () => {
      await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim') on conflict (chave) do update set valor = 'sim';
        insert into auth.users (id, email) values ('${E}', 'limites@x.test');
        delete from privado.config where chave = 'cadastro_aberto';`);
    });
    const varios = (n: number) =>
      como(E, () =>
        db.query(`insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup)
          select 'saida', 1, '2026-12-05', 'x', 'x', 'x' from generate_series(1, ${n})`),
      );

    it("plano gratuito para em 300 lançamentos no mês, tudo ou nada; plano sem limite continua", async () => {
      await varios(290);
      await expect(varios(11)).rejects.toThrow(/permite 300 lançamentos novos por mês. Restam 10/);
      await varios(10);
      await expect(varios(1)).rejects.toThrow(/Restam 0/);
      await db.query(`update public.empresas set plano_id = 'equipe' where id = (select empresa_atual_id from public.usuarios where id = '${E}')`);
      await varios(50);
    });

    it("no máximo 5 empresas por administrador", async () => {
      for (let i = 0; i < 4; i++) await como(E, () => db.query(`select public.criar_empresa('Empresa ${i}')`));
      await expect(como(E, () => db.query(`select public.criar_empresa('Mais uma')`))).rejects.toThrow(/máximo/);
    });

    it("valor acima do teto não entra", async () => {
      await expect(como(E, () => inserirTransacao().then(() => db.query(`update public.transacoes set valor_centavos = 10000000001`)))).rejects.toThrow(
        /valor_teto/,
      );
      await expect(como(E, () => db.query(`insert into public.metas (tipo, valor_centavos) values ('guardar', 10000000001)`))).rejects.toThrow(/valor_teto/);
    });

    it("IA: 40 usos por pessoa por dia, e ninguém mexe no contador", async () => {
      const usar = async () => (await como(E, () => db.query<{ ok: boolean }>(`select public.usar_ia() ok`))).rows[0].ok;
      for (let i = 0; i < 40; i++) expect(await usar()).toBe(true);
      expect(await usar()).toBe(false);
      await expect(como(E, () => db.query(`delete from privado.uso_ia`))).rejects.toThrow(/permission denied/);
      await expect(comoAnon(() => db.query(`select public.usar_ia()`))).rejects.toThrow(/permission denied/);
    });

    it("notificação só para os serviços dos navegadores", async () => {
      const reg = (url: string) => como(E, () => db.query(`select public.registrar_inscricao_push($1, 'chave-p256dh', 'auth1', 'x')`, [url]));
      for (const ruim of ["https://mal.com/x", "https://fcm.googleapis.com.mal.com/x", "https://fcm.googleapis.com@mal.com/x"]) {
        await expect(reg(ruim)).rejects.toThrow(/endereco_invalido/);
      }
      await reg("https://web.push.apple.com/abc");
    });
  });
});

describe("operações de dinheiro: inteiras ou nada", () => {
  const F = "00000000-0000-0000-0000-0000000000f2";
  const G = "00000000-0000-0000-0000-0000000000f3"; // consulta na empresa de F
  let empresa: string;
  beforeAll(async () => {
    await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim') on conflict (chave) do update set valor = 'sim';
      insert into auth.users (id, email) values ('${F}', 'operacoes@x.test'), ('${G}', 'consulta-op@x.test');
      delete from privado.config where chave = 'cadastro_aberto';`);
    empresa = (await db.query<{ e: string }>(`select empresa_atual_id e from public.usuarios where id = '${F}'`)).rows[0].e;
    await db.exec(`insert into public.membros (empresa_id, usuario_id, papel) values ('${empresa}', '${G}', 'visualizador');
      update public.usuarios set empresa_atual_id = '${empresa}' where id = '${G}';`);
  });

  const recorrencia = async (frequencia: string, data: string, dia: number | null) =>
    (
      await como(F, () =>
        db.query<{ id: string }>(
          `insert into public.recorrencias (descricao, tipo, valor_centavos, frequencia, dia, proxima_data) values ('Aluguel', 'saida', 100000, $1, $2, $3) returning id`,
          [frequencia, dia, data],
        ),
      )
    ).rows[0].id;
  const lancar = (id: string, data: string, quem = F) => como(quem, () => db.query(`select public.lancar_recorrencia($1, $2, 'aluguel')`, [id, data]));
  const proxima = async (id: string) =>
    (await db.query<{ d: string }>(`select to_char(proxima_data, 'YYYY-MM-DD') d from public.recorrencias where id = '${id}'`)).rows[0].d;

  it("recorrência: o segundo clique é recusado e só um lançamento existe", async () => {
    const id = await recorrencia("mensal", "2027-01-31", 31);
    await lancar(id, "2027-01-31");
    await expect(lancar(id, "2027-01-31")).rejects.toThrow(/já foi lançado/);
    const r = await db.query<{ n: number; chave: string }>(
      `select count(*)::int n, min(chave_dedup) chave from public.transacoes where recorrencia_id = '${id}'`,
    );
    expect(r.rows[0].n).toBe(1);
    expect(r.rows[0].chave).toMatch(/^2027-01-31\|100000\|aluguel\|/);
  });

  it("recorrência: dia 31 passa por fevereiro e volta a ser 31; 29/02 anual; semanal soma 7", async () => {
    const id = await recorrencia("mensal", "2027-01-31", 31);
    const datas = [];
    for (let i = 0; i < 4; i++) {
      await lancar(id, await proxima(id));
      datas.push(await proxima(id));
    }
    expect(datas).toEqual(["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    const anual = await recorrencia("anual", "2028-02-29", 29);
    await lancar(anual, "2028-02-29");
    expect(await proxima(anual)).toBe("2029-02-28");
    const semanal = await recorrencia("semanal", "2026-12-29", null);
    await lancar(semanal, "2026-12-29");
    expect(await proxima(semanal)).toBe("2027-01-05");
    const semDia = await recorrencia("mensal", "2026-12-15", null);
    await lancar(semDia, "2026-12-15");
    expect(await proxima(semDia)).toBe("2027-01-15");
  });

  it("recorrência: pausada, de outra empresa ou com papel de consulta não lança", async () => {
    const id = await recorrencia("mensal", "2027-01-10", 10);
    await expect(lancar(id, "2027-01-10", B)).rejects.toThrow(/não encontrada/);
    await expect(lancar(id, "2027-01-10", G)).rejects.toThrow(/não encontrada/);
    await db.query(`update public.recorrencias set ativa = false where id = '${id}'`);
    await expect(lancar(id, "2027-01-10")).rejects.toThrow(/pausada/);
    expect((await db.query(`select 1 from public.transacoes where recorrencia_id = '${id}'`)).rows).toHaveLength(0);
  });

  const naEspera = async () =>
    (
      await como(F, () =>
        db.query<{ id: string }>(`insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup, observacao)
          values ('entrada', 10000, null, 'Parte do Zé', 'parte do ze', 'sem-data|10000|parte do ze|', 'nota') returning id`),
      )
    ).rows[0].id;
  const receber = (id: string, valor: number, quem = F, esperado = 10000) =>
    como(quem, () =>
      db.query<{ novo_id: string | null; valor_antes: number }>(`select * from public.receber_da_espera($1, '2026-12-20', $2, $3)`, [id, valor, esperado]),
    );
  const linha = async (id: string) =>
    (
      await db.query<{ v: number; d: string | null; s: string; c: string }>(
        `select valor_centavos::int v, to_char(data, 'YYYY-MM-DD') d, status::text s, chave_dedup c from public.transacoes where id = '${id}'`,
      )
    ).rows[0];

  it("recebimento parcial: o total não muda, e desfazer devolve tudo", async () => {
    const id = await naEspera();
    const { novo_id } = (await receber(id, 4000)).rows[0];
    expect(await linha(novo_id!)).toEqual({ v: 4000, d: "2026-12-20", s: "pago", c: "2026-12-20|4000|parte do ze|" });
    expect(await linha(id)).toEqual({ v: 6000, d: null, s: "pago", c: "sem-data|6000|parte do ze|" });
    // Um segundo clique com o valor da tela antiga não pode passar do que sobrou.
    await expect(receber(id, 10000)).rejects.toThrow(/maior que o esperado/);
    // Nem um segundo clique com o mesmo valor, que ainda caberia no que sobrou.
    await expect(receber(id, 4000)).rejects.toThrow(/já mudou/);
    await como(F, () => db.query(`select public.desfazer_recebimento($1, $2, 10000)`, [id, novo_id]));
    expect((await linha(novo_id!)).s).toBe("cancelado");
    expect(await linha(id)).toEqual({ v: 10000, d: null, s: "pago", c: "sem-data|10000|parte do ze|" });
    // Desfazer duas vezes não soma de novo.
    await expect(como(F, () => db.query(`select public.desfazer_recebimento($1, $2, 10000)`, [id, novo_id]))).rejects.toThrow(/mudou depois/);
  });

  it("recebimento inteiro: uma vez só; consulta e outra empresa não recebem", async () => {
    const id = await naEspera();
    await expect(receber(id, 10000, G)).rejects.toThrow(/não encontrado/);
    await expect(receber(id, 10000, B)).rejects.toThrow(/não encontrado/);
    expect((await receber(id, 10000)).rows).toEqual([{ novo_id: null, valor_antes: 10000 }]);
    await expect(receber(id, 10000)).rejects.toThrow(/não está mais na espera/);
    await como(F, () => db.query(`select public.desfazer_recebimento($1, null, 10000)`, [id]));
    expect((await linha(id)).d).toBeNull();
  });

  it("envio repetido: o banco aceita o mesmo código uma vez por empresa", async () => {
    const codigo = "00000000-0000-4000-8000-0000000000aa";
    await como(F, () => inserirTransacao(", envio_id", `, '${codigo}'`));
    await expect(como(F, () => inserirTransacao(", envio_id", `, '${codigo}'`))).rejects.toThrow(/transacoes_envio_unico/);
    await como(A, () => inserirTransacao(", envio_id", `, '${codigo}'`));
  });

  it("sem login ninguém chama as funções", async () => {
    await expect(comoAnon(() => db.query(`select public.desfazer_recebimento(gen_random_uuid(), null, 1)`))).rejects.toThrow(/permission denied/);
  });
});

describe("base rápida e conta recuperável", () => {
  const E = "00000000-0000-0000-0000-00000000005e";
  const comNivel = async <T>(nivel: "aal1" | "aal2", fn: () => Promise<T>) => {
    await db.exec(`select set_config('request.jwt.claims', '{"aal":"${nivel}"}', false);`);
    try {
      return await como(E, fn);
    } finally {
      await db.exec(`select set_config('request.jwt.claims', '', false);`);
    }
  };
  const usar = async (codigo: string) =>
    (await comNivel("aal1", () => db.query<{ r: string }>(`select public.usar_codigo_recuperacao($1) r`, [codigo]))).rows[0].r;
  const gerar = async () => (await comNivel("aal2", () => db.query<{ c: string[] }>(`select public.gerar_codigos_recuperacao() c`))).rows[0].c;

  beforeAll(async () => {
    await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim');
      insert into auth.users (id, email) values ('${E}', 'e@teste.test');
      delete from privado.config where chave = 'cadastro_aberto';`);
  });

  it("toda chave estrangeira tem índice", async () => {
    const r = await db.query(`select k.conrelid::regclass::text, k.conname from pg_constraint k join pg_namespace n on n.oid = k.connamespace
      where k.contype = 'f' and n.nspname in ('public', 'privado') and not exists (
        select 1 from pg_index i where i.indrelid = k.conrelid and (i.indkey::int2[])[0:cardinality(k.conkey) - 1] @> k.conkey)`);
    expect(r.rows).toEqual([]);
  });

  it("uma regra permissiva por tabela e operação", async () => {
    const r = await db.query(`select tablename, cmd from pg_policies where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd <> 'ALL'
      group by 1, 2 having count(*) > 1`);
    expect(r.rows).toEqual([]);
    const misturadas = await db.query(`select tablename from pg_policies where schemaname = 'public' and permissive = 'PERMISSIVE'
      group by 1 having bool_or(cmd = 'ALL') and count(*) > 1`);
    expect(misturadas.rows).toEqual([]);
  });

  it("dados do site: só os da empresa de quem pede, iguais aos das tabelas", async () => {
    type Site = { categorias: { id: string }[]; equipe: { id: string }[]; empresas: { papel: string }[]; contagens: Record<string, number>; pix: unknown };
    const ler = async (u: string) => (await como(u, () => db.query<{ d: Site }>(`select public.dados_do_site('2026-12-25') d`))).rows[0].d;
    const [e, a] = [await ler(E), await ler(A)];
    expect(e.categorias).toHaveLength(12);
    expect(e.equipe.map((m) => m.id)).toEqual([E]);
    expect(e.empresas).toHaveLength(1);
    expect(e.contagens).toEqual({ revisao: 0, meus: 0, espera: 0, vencidos: 0 });
    expect(e.pix).toBeNull();
    const deE = new Set(e.categorias.map((c) => c.id));
    expect(a.categorias.some((c) => deE.has(c.id))).toBe(false);
    const espera = await como(A, () => db.query<{ n: number }>(`select count(*)::int n from public.transacoes where data is null and status <> 'cancelado'`));
    expect(a.contagens.espera).toBe(espera.rows[0].n);
    await expect(comoAnon(() => db.query(`select public.dados_do_site('2026-12-25')`))).rejects.toThrow(/permission denied/);
  });

  it("código de recuperação: só sai com as duas etapas confirmadas, vale uma vez e desliga as duas etapas", async () => {
    await db.query(`insert into auth.mfa_factors values ($1, 'verified')`, [E]);
    await expect(comNivel("aal1", () => db.query(`select public.gerar_codigos_recuperacao()`))).rejects.toThrow(/código de verificação/);
    const velhos = await gerar();
    const codigos = await gerar();
    expect(codigos).toHaveLength(8);
    expect(codigos[0]).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
    const lerDados = () => comNivel("aal1", () => db.query(`select id from public.categorias`));
    expect((await lerDados()).rows).toHaveLength(0);
    expect(await usar(velhos[0])).toBe("errado"); // gerar de novo troca os anteriores
    expect(await usar(codigos[3].toUpperCase().replaceAll("-", " "))).toBe("ok");
    expect((await lerDados()).rows).toHaveLength(12);
    expect(await usar(codigos[4])).toBe("errado");
  });

  it("código de recuperação: 8 erros travam por uma hora, até com o código certo; ninguém lê os resumos", async () => {
    await db.query(`insert into auth.mfa_factors values ($1, 'verified')`, [E]);
    const [certo] = await gerar();
    for (let i = 0; i < 8; i++) expect(await usar("0000-0000-0000")).toBe("errado");
    expect(await usar(certo)).toBe("espere");
    await db.query(`update privado.codigos_recuperacao set ultimo_erro = now() - interval '61 minutes' where usuario_id = $1`, [E]);
    expect(await usar(certo)).toBe("ok");
    await expect(como(E, () => db.query(`select * from privado.codigos_recuperacao`))).rejects.toThrow(/permission denied/);
    await expect(comoAnon(() => db.query(`select public.usar_codigo_recuperacao('x')`))).rejects.toThrow(/permission denied/);
    expect((await comoAnon(() => db.query(`select public.no_ar() r`))).rows).toEqual([{ r: true }]);
  });
});

describe("furos da auditoria de 25/12", () => {
  const H = "00000000-0000-0000-0000-0000000000a1"; // dono
  const I = "00000000-0000-0000-0000-0000000000a2"; // convidado, sem empresa própria
  let empresa: string;
  let conta: string;
  const q = async <T extends object = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
  const eu = async <T extends object = Record<string, unknown>>(sql: string, p: unknown[] = [], quem = H) => (await como(quem, () => db.query<T>(sql, p))).rows;
  const lancar = async (valor: number, data: string | null, chave: string) =>
    (
      await eu<{ id: string }>(
        `insert into public.transacoes (tipo, valor_centavos, data, conta_id, descricao, descricao_normalizada, chave_dedup)
         values ('saida', $1, $2, $3, 'x', 'x', $4) returning id`,
        [valor, data, conta, chave],
      )
    )[0].id;
  const item = async (valor: number, chave: string, cancelado = false) =>
    (
      await q<{ id: string }>(
        `insert into public.extrato_itens (empresa_id, extrato_id, conta_id, data, valor_centavos, descricao, chave, cancelado)
         select $1, e.id, $2, '2026-12-10', $3, 'PIX', $4, $5 from public.extratos e where e.empresa_id = $1 limit 1 returning id`,
        [empresa, conta, valor, chave, cancelado],
      )
    )[0].id;
  const chave = async (id: string) => (await q<{ c: string }>(`select chave_dedup c from public.transacoes where id = $1`, [id]))[0].c;
  const pares = (i: string, t: string) => JSON.stringify([{ item: i, transacao: t }]);

  beforeAll(async () => {
    await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim') on conflict do nothing;
      insert into auth.users (id, email) values ('${H}', 'h@x.test');
      delete from privado.config where chave = 'cadastro_aberto';`);
    empresa = (await q<{ e: string }>(`select empresa_atual_id e from public.usuarios where id = $1`, [H]))[0].e;
    await db.exec(`insert into auth.users (id, email, raw_app_meta_data) values ('${I}', 'i@x.test', '{"empresa_id": "${empresa}", "papel": "editor"}')`);
    conta = (await eu<{ id: string }>(`insert into public.contas (nome) values ('Banco') returning id`))[0].id;
    await q(`insert into public.extratos (empresa_id, conta_id, nome_arquivo, inicio, fim) values ($1, $2, 'e.ofx', '2026-12-01', '2026-12-31')`, [
      empresa,
      conta,
    ]);
  });

  it("quem é removido da equipe vai para uma empresa sua e não recebe mais avisos da antiga", async () => {
    await eu(`select public.registrar_inscricao_push('https://fcm.googleapis.com/fcm/send/i', 'chave-p256dh', 'auth1', 'teste')`, [], I);
    await eu(`delete from public.membros where usuario_id = $1 returning usuario_id`, [I]);
    const [depois] = await q<{ e: string; nome: string; papel: string }>(
      `select u.empresa_atual_id e, m.papel, e.nome from public.usuarios u
       join public.membros m on m.usuario_id = u.id and m.empresa_id = u.empresa_atual_id join public.empresas e on e.id = m.empresa_id where u.id = $1`,
      [I],
    );
    expect(depois.e).not.toBe(empresa);
    expect(depois.papel).toBe("admin");
    expect(await eu(`select 1 from public.transacoes`, [], I)).toHaveLength(0);
    // Mesmo que o perfil ficasse apontando para a empresa antiga, os avisos não sairiam.
    await q(`update public.usuarios set empresa_atual_id = $1 where id = $2`, [empresa, I]);
    const avisos = await comoAnon(() => db.query<{ d: { usuario_id: string }[] | null }>(`select public.dados_avisos('segredo-teste') d`));
    expect((avisos.rows[0].d ?? []).map((u) => u.usuario_id)).not.toContain(I);
    await q(`update public.usuarios set empresa_atual_id = $1 where id = $2`, [depois.e, I]);
  });

  it("avisa o que era para ter entrado ontem e continua em aberto, só na empresa da pessoa", async () => {
    const receber = async (u: string) => {
      const r = await comoAnon(() =>
        db.query<{ d: { usuario_id: string; receber: { descricao: string; valor: number }[] }[] | null }>(`select public.dados_avisos('segredo-teste') d`),
      );
      return r.rows[0].d?.find((x) => x.usuario_id === u)?.receber;
    };
    await q(`insert into public.inscricoes_push (usuario_id, endpoint, p256dh, auth) values ($1, 'https://fcm.googleapis.com/receber', 'p', 'a')`, [H]);
    expect(await receber(H)).toEqual([]);
    const novo = (tipo: string, descricao: string, dias: number, status: string) =>
      eu(
        `insert into public.transacoes (tipo, valor_centavos, data, vencimento, descricao, descricao_normalizada, chave_dedup, status)
         values ($1, 900, null, (now() at time zone 'America/Sao_Paulo')::date - $2::int, $3, lower($3), $3, $4::public.status_lancamento) returning id`,
        [tipo, dias, descricao, status],
      );
    await novo("entrada", "Atrasou", 1, "aprovado");
    await novo("entrada", "Vence hoje", 0, "aprovado");
    await novo("entrada", "Antigo", 2, "aprovado");
    await novo("entrada", "Cancelado", 1, "cancelado");
    await novo("saida", "Conta", 1, "aprovado");
    expect((await receber(H))?.map((r) => [r.descricao, r.valor])).toEqual([["Atrasou", 900]]);
  });

  it("aviso que não chegou pode ser enviado de novo, só com o segredo", async () => {
    const registrar = async () =>
      (await comoAnon(() => db.query<{ r: string[] }>(`select public.registrar_avisos('segredo-teste', '${H}', array['a:1']) r`))).rows[0].r;
    expect(await registrar()).toEqual(["a:1"]);
    await expect(comoAnon(() => db.query(`select public.esquecer_avisos('errado', '${H}', array['a:1'])`))).rejects.toThrow(/não autorizado/);
    await expect(eu(`select public.esquecer_avisos('segredo-teste', '${H}', array['a:1'])`)).rejects.toThrow(/permission denied/);
    await comoAnon(() => db.query(`select public.esquecer_avisos('segredo-teste', '${H}', array['a:1'])`));
    expect(await registrar()).toEqual(["a:1"]);
  });

  it("a chave de repetidos acompanha a data, e só a data", async () => {
    const t = await lancar(500, null, `sem-data|500|x|${conta}`);
    await eu(`update public.transacoes set data = '2026-12-09' where id = $1 returning id`, [t]);
    expect(await chave(t)).toBe(`2026-12-09|500|x|${conta}`);
    const parcela = await lancar(500, "2026-12-01", `2026-12-01|900|x|${conta}|parcela|1/2`);
    await eu(`update public.transacoes set data = null where id = $1 returning id`, [parcela]);
    expect(await chave(parcela)).toBe(`sem-data|900|x|${conta}|parcela|1/2`);
    // Quem já manda a chave certa continua mandando nela.
    await eu(`update public.transacoes set data = '2026-12-02', chave_dedup = 'minha' where id = $1 returning id`, [parcela]);
    expect(await chave(parcela)).toBe("minha");
  });

  it("mudar o valor de um lançamento conciliado devolve o item às pendências, sem mexer na situação", async () => {
    const t = await lancar(700, "2026-12-10", "k1");
    const i = await item(-700, "k1");
    await eu(`select public.conciliar($1::jsonb)`, [pares(i, t)]);
    await eu(`update public.transacoes set descricao = 'outra' where id = $1 returning id`, [t]);
    expect((await q(`select transacao_id from public.extrato_itens where id = $1`, [i]))[0].transacao_id).toBe(t);
    await eu(`update public.transacoes set valor_centavos = 701 where id = $1 returning id`, [t]);
    expect((await q(`select transacao_id from public.extrato_itens where id = $1`, [i]))[0].transacao_id).toBeNull();
    expect((await q(`select status, conferido, valor_centavos::int v from public.transacoes where id = $1`, [t]))[0]).toEqual({
      status: "pago",
      conferido: false,
      v: 701,
    });
  });

  it("item de extrato cancelado não liga", async () => {
    const t = await lancar(800, "2026-12-10", "k2");
    await expect(eu(`select public.conciliar($1::jsonb)`, [pares(await item(-800, "k2", true), t)])).rejects.toThrow(/mudou enquanto/);
  });

  it("lançar do extrato é tudo ou nada", async () => {
    const [bom, ruim] = [await item(-900, "k3"), await item(-901, "k4")];
    const ids = ["00000000-0000-4000-8000-0000000000c1", "00000000-0000-4000-8000-0000000000c2"];
    const linha = (id: string, valor: number) => ({
      id,
      tipo: "saida",
      valor_centavos: valor,
      data: "2026-12-10",
      descricao: "Pix",
      descricao_normalizada: "pix",
      conta_id: conta,
      eh_pagamento_fatura: false,
      chave_dedup: `2026-12-10|${valor}|pix|${conta}`,
    });
    const chamar = (l: object[], p: object[], quem = H) =>
      eu<{ n: number }>(`select public.lancar_do_extrato($1::jsonb, $2::jsonb) n`, [JSON.stringify(l), JSON.stringify(p)], quem);
    const doisPares = ids.map((transacao, k) => ({ item: [bom, ruim][k], transacao }));
    await expect(chamar([linha(ids[0], 900), linha(ids[1], 900)], doisPares)).rejects.toThrow(/mudou enquanto/);
    expect(await q(`select 1 from public.transacoes where id = any ($1)`, [ids])).toHaveLength(0);
    expect((await chamar([linha(ids[0], 900), linha(ids[1], 901)], doisPares))[0].n).toBe(2);
    expect(await q(`select origem, conferido, usuario_id from public.transacoes where id = any ($1)`, [ids])).toEqual(
      ids.map(() => ({ origem: "extrato", conferido: true, usuario_id: H })),
    );
    await expect(comoAnon(() => db.query(`select public.lancar_do_extrato('[]', '[]')`))).rejects.toThrow(/permission denied/);
  });

  it("usos dos cadastros: iguais aos das tabelas e só da empresa de quem pede", async () => {
    const [{ u }] = await eu<{ u: { contas: Record<string, number>; pessoas: Record<string, number> } }>(`select public.usos_dos_cadastros() u`);
    const [{ n }] = await q<{ n: number }>(`select count(*)::int n from public.transacoes where conta_id = $1`, [conta]);
    expect(u.contas).toEqual({ [conta]: n });
    expect((await eu<{ u: { contas: object } }>(`select public.usos_dos_cadastros() u`, [], I))[0].u.contas).toEqual({});
  });

  it("juntar: leva lançamentos, regras, metas e documentos de uma vez, e só dentro da empresa", async () => {
    const id = async (sql: string, p: unknown[] = []) => (await eu<{ id: string }>(sql, p))[0].id;
    const pessoa = (n: string) => id(`insert into public.pessoas (nome, nome_normalizado) values ($1, $1) returning id`, [n]);
    const categoria = (n: string) =>
      id(`insert into public.categorias (nome, nome_normalizado, cor, icone) values ($1, $1, '#112233', 'tag') returning id`, [n]);
    const [ana, anna] = [await pessoa("ana j"), await pessoa("anna j")];
    const [luz, energia] = [await categoria("luz j"), await categoria("energia j")];
    const t = await id(
      `insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, chave_dedup, conta_id, categoria_id, pessoa_id)
       values ('saida', 100, '2026-12-01', 'j', 'j', 'juntar', $1, $2, $3) returning id`,
      [conta, luz, anna],
    );
    const regra = await id(`insert into public.regras_categorizacao (padrao, categoria_id, pessoa_id) values ('juntar', $1, $2) returning id`, [luz, anna]);
    const meta = await id(`insert into public.metas (tipo, categoria_id, valor_centavos) values ('limite_categoria', $1, 100) returning id`, [luz]);
    const doc = await id(
      `insert into public.anexos (nome, tipo, tamanho, provedor, externo_id, pessoa_id) values ('a.pdf', 'application/pdf', 1, 'drive', 'x', $1) returning id`,
      [anna],
    );

    await expect(eu(`select public.juntar_pessoas($1, $1)`, [ana])).rejects.toThrow(/Não encontrei/);
    await expect(eu(`select public.juntar_pessoas($1, $2)`, [anna, ana], A)).rejects.toThrow(/Não encontrei/);
    await expect(eu(`select public.juntar_categorias($1, $2)`, [luz, energia], A)).rejects.toThrow(/Não encontrei/);
    await expect(comoAnon(() => db.query(`select public.juntar_pessoas($1, $2)`, [anna, ana]))).rejects.toThrow(/permission denied/);

    expect(await eu(`select public.juntar_pessoas($1, $2) n`, [anna, ana])).toEqual([{ n: 1 }]);
    expect(await eu(`select public.juntar_categorias($1, $2) n`, [luz, energia])).toEqual([{ n: 1 }]);
    expect(await q(`select categoria_id c, pessoa_id p from public.transacoes where id = $1`, [t])).toEqual([{ c: energia, p: ana }]);
    expect(await q(`select categoria_id c, pessoa_id p from public.regras_categorizacao where id = $1`, [regra])).toEqual([{ c: energia, p: ana }]);
    expect(await q(`select categoria_id c from public.metas where id = $1`, [meta])).toEqual([{ c: energia }]);
    expect(await q(`select pessoa_id p from public.anexos where id = $1`, [doc])).toEqual([{ p: ana }]);
    expect(await q(`select id from public.pessoas where id = $1 union select id from public.categorias where id = $2`, [anna, luz])).toEqual([]);
  });

  it("excluir a conta apaga também o histórico da empresa, e o dos outros fica", async () => {
    const total = async (e: string) => (await q<{ n: number }>(`select count(*)::int n from public.auditoria where empresa_id = $1`, [e]))[0].n;
    const antesA = await total(empresaA);
    expect(await total(empresa)).toBeGreaterThan(0);
    await expect(q(`delete from public.auditoria where empresa_id = $1`, [empresa])).rejects.toThrow(/não pode ser mudado/);
    await eu(`select public.excluir_minha_conta()`);
    expect(await total(empresa)).toBe(0);
    expect(await total(empresaA)).toBe(antesA);
    await expect(q(`delete from public.auditoria where empresa_id = $1`, [empresaA])).rejects.toThrow(/não pode ser mudado/);
    // Ninguém logado abre a porta sozinho.
    await expect(
      eu(`select set_config('saldo.excluindo_empresas', 'sim', false)`, [], A).then(() => eu(`delete from public.auditoria`, [], A)),
    ).rejects.toThrow(/permission denied/);
    await q(`select set_config('saldo.excluindo_empresas', '', false)`);
  });
});

describe("API para outros programas", () => {
  const J = "00000000-0000-0000-0000-0000000000b1"; // dono
  const K = "00000000-0000-0000-0000-0000000000b2"; // editor
  let empresa: string;
  let conta: string;
  let n = 0;
  const q = async <T extends object = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
  type Lancamento = { id: string; data: string | null; valor_centavos: number; situacao: string; pessoa: { nome: string } | null };
  type Resposta = { repetido: boolean; lancamentos: Lancamento[] };
  /** Como o servidor do site chama: sem login, com a chave no pedido. */
  const api = async <T>(sql: string, p: unknown[]) => (await comoAnon(() => db.query<{ r: T }>(`select ${sql} r`, p))).rows[0].r;
  const criar = async (quem = J, lancar = true, dias = 30) => {
    const chave = `saldo_teste${++n}`;
    const [{ id }] = (
      await como(quem, () =>
        db.query<{ id: string }>(`select public.criar_chave_api('Atalho', 'saldo_test', encode(sha256(convert_to($1, 'UTF8')), 'hex'), $2, $3) id`, [
          chave,
          lancar,
          dias,
        ]),
      )
    ).rows;
    return { chave, id };
  };
  const linha = (valor: number, data: string | null = "2026-12-20", extra = {}) => ({
    tipo: "saida",
    valor_centavos: valor,
    data,
    descricao: "Café",
    descricao_normalizada: "cafe",
    conta_id: conta,
    chave_dedup: `${data ?? "sem-data"}|${valor}|cafe|${conta}`,
    ...extra,
  });
  const lancar = (chave: string, linhas: object[], pessoa = "", permitir = false) =>
    api<Resposta>(`public.api_lancar($1, $2::jsonb, $3, lower($3), $4)`, [chave, JSON.stringify(linhas), pessoa, permitir]);
  const listar = (chave: string, filtro: object = {}) => api<Lancamento[]>(`public.api_lancamentos($1, $2::jsonb)`, [chave, JSON.stringify(filtro)]);

  beforeAll(async () => {
    await db.exec(`insert into privado.config values ('cadastro_aberto', 'sim') on conflict do nothing;
      insert into auth.users (id, email) values ('${J}', 'j@x.test');
      delete from privado.config where chave = 'cadastro_aberto';`);
    empresa = (await q<{ e: string }>(`select empresa_atual_id e from public.usuarios where id = $1`, [J]))[0].e;
    await db.exec(`insert into auth.users (id, email, raw_app_meta_data) values ('${K}', 'k@x.test', '{"empresa_id": "${empresa}", "papel": "editor"}')`);
    conta = (await q<{ id: string }>(`select id from public.contas where empresa_id = $1 limit 1`, [empresa]))[0].id;
  });

  it("lança em nome do dono, só na empresa da chave, e o histórico mostra quem foi", async () => {
    const { chave } = await criar(K);
    const r = await lancar(chave, [linha(1200)], "Ana");
    expect(r).toMatchObject({ repetido: false, lancamentos: [{ valor_centavos: 1200, situacao: "pago", pessoa: { nome: "Ana" } }] });
    expect(await q(`select empresa_id, usuario_id, origem from public.transacoes where id = $1`, [r.lancamentos[0].id])).toEqual([
      { empresa_id: empresa, usuario_id: K, origem: "api" },
    ]);
    expect(
      await q(`select usuario_id from public.auditoria where empresa_id = $1 and tabela = 'transacoes' order by criado_em desc limit 1`, [empresa]),
    ).toEqual([{ usuario_id: K }]);
    const deA = (await q<{ id: string }>(`select id from public.transacoes where empresa_id = $1 limit 1`, [empresaA]))[0].id;
    expect(await api(`public.api_lancamento($1, $2)`, [chave, deA])).toBeNull();
    expect(await api(`public.api_cancelar($1, $2)`, [chave, deA])).toBeNull();
    expect((await listar(chave)).map((l) => l.id)).toEqual([r.lancamentos[0].id]);
    // Conta de outra empresa no pedido: a chave estrangeira por empresa recusa.
    const contaA = (await q<{ id: string }>(`select id from public.contas where empresa_id = $1 limit 1`, [empresaA]))[0].id;
    await expect(lancar(chave, [linha(1, "2026-12-01", { conta_id: contaA })])).rejects.toThrow(/transacoes_conta_fk/);
  });

  it("repetir o mesmo envio devolve o primeiro; um igual sem querer é recusado", async () => {
    const { chave } = await criar();
    const envio_id = "00000000-0000-4000-8000-0000000000d1";
    const um = await lancar(chave, [linha(3300, "2026-12-20", { envio_id })]);
    const dois = await lancar(chave, [linha(3300, "2026-12-20", { envio_id })]);
    expect(dois).toEqual({ repetido: true, lancamentos: um.lancamentos });
    await expect(lancar(chave, [linha(3300)])).rejects.toThrow(/Já existe um lançamento igual/);
    expect((await lancar(chave, [linha(3300)], "", true)).repetido).toBe(false);
  });

  it("páginas pelo cursor: nenhum repetido, nenhum pulado, sem data primeiro", async () => {
    const { chave } = await criar();
    await lancar(chave, [linha(10, null)]);
    await lancar(chave, [linha(11, null)]);
    const inteira = await listar(chave, { limite: 1000 });
    expect(inteira[0].data).toBeNull();
    const vistos: string[] = [];
    let cursor = {};
    for (;;) {
      const pagina = await listar(chave, { limite: 2, ...cursor });
      vistos.push(...pagina.map((l) => l.id));
      if (pagina.length < 2) break;
      cursor = { cursor_data: pagina.at(-1)!.data, cursor_id: pagina.at(-1)!.id };
    }
    expect(vistos).toEqual(inteira.map((l) => l.id));
    expect((await listar(chave, { de: "2026-12-20", ate: "2026-12-20" })).every((l) => l.data === "2026-12-20")).toBe(true);
  });

  it("cancelar tira dos totais e guarda; o saldo das contas é o mesmo do site", async () => {
    const { chave } = await criar();
    const { lancamentos } = await lancar(chave, [linha(7700)]);
    expect(await api<Lancamento>(`public.api_cancelar($1, $2)`, [chave, lancamentos[0].id])).toMatchObject({ situacao: "cancelado" });
    expect((await listar(chave)).map((l) => l.id)).not.toContain(lancamentos[0].id);
    const contexto = await api<{ contas: { id: string; saldo_centavos: number }[]; categorias: unknown[]; empresa: { id: string } }>(
      `public.api_contexto($1, '2026-12-25')`,
      [chave],
    );
    expect(contexto.empresa.id).toBe(empresa);
    expect(contexto.categorias).toHaveLength(12);
    const site = (await como(J, () => db.query<{ conta_id: string; saldo: number }>(`select conta_id, saldo::int from public.saldos_das_contas('2026-12-25')`)))
      .rows;
    expect(contexto.contas.map((c) => [c.id, c.saldo_centavos])).toEqual(site.map((c) => [c.conta_id, c.saldo]));
  });

  it("chave de leitura não grava; desligada, vencida, inventada ou de quem saiu não entra", async () => {
    const leitura = await criar(J, false);
    await expect(lancar(leitura.chave, [linha(1)])).rejects.toMatchObject({ code: "PT403" });
    expect((await como(K, () => db.query<{ d: boolean }>(`select public.desligar_chave_api($1) d`, [leitura.id]))).rows[0].d).toBe(false); // não é dele
    expect((await como(J, () => db.query<{ d: boolean }>(`select public.desligar_chave_api($1) d`, [leitura.id]))).rows[0].d).toBe(true);
    await expect(listar(leitura.chave)).rejects.toMatchObject({ code: "PT401" });
    await expect(listar("saldo_inventada")).rejects.toMatchObject({ code: "PT401" });
    const vencida = await criar();
    await q(`update public.chaves_api set expira_em = now() where id = $1`, [vencida.id]);
    await expect(listar(vencida.chave)).rejects.toMatchObject({ code: "PT401" });
    const deK = await criar(K);
    await q(`update public.membros set papel = 'visualizador' where usuario_id = $1`, [K]);
    await expect(lancar(deK.chave, [linha(2)])).rejects.toMatchObject({ code: "PT403" });
    await expect(criar(K)).rejects.toThrow(/só de consulta/);
    await como(J, () => db.query(`delete from public.membros where usuario_id = $1`, [K]));
    await expect(listar(deK.chave)).rejects.toMatchObject({ code: "PT401" });
  });

  it("no máximo 120 pedidos por minuto por chave, e 10 chaves por empresa", async () => {
    const { chave, id } = await criar();
    await q(`insert into privado.uso_api values ($1, date_trunc('minute', now()), 120) on conflict (chave_id, minuto) do update set quantidade = 120`, [id]);
    await expect(listar(chave)).rejects.toMatchObject({ code: "PT429" });
    await expect(
      (async () => {
        for (let i = 0; i < 11; i++) await criar();
      })(),
    ).rejects.toThrow(/10 chaves/);
  });

  it("ninguém lê o resumo da chave nem chama as funções pelo lado errado", async () => {
    await expect(como(J, () => db.query(`select resumo from public.chaves_api`))).rejects.toThrow(/permission denied/);
    await expect(como(J, () => db.query(`select public.api_lancamentos('x', '{}')`))).rejects.toThrow(/permission denied/);
    await expect(comoAnon(() => db.query(`select 1 from public.chaves_api`))).rejects.toThrow(/permission denied/);
    await expect(comoAnon(() => db.query(`select privado.entrar_com_chave('x', false)`))).rejects.toThrow(/permission denied/);
    expect((await como(B, () => db.query(`select id from public.chaves_api`))).rows).toEqual([]);
    expect((await como(J, () => db.query(`select id, nome, inicio from public.chaves_api`))).rows.length).toBeGreaterThan(0);
  });
});

describe("cofrinhos e resumo de domingo", () => {
  const criar = (quem: string, nome = "Viagem") =>
    como(quem, () => db.query<{ id: string }>(`insert into public.cofrinhos (nome, objetivo_centavos) values ($1, 200000) returning id`, [nome]));

  it("quem edita cria e altera; ninguém apaga; o autor é quem está logado", async () => {
    const { id } = (await criar(D)).rows[0];
    const lido = await como(A, () => db.query<{ usuario_id: string }>(`select usuario_id from public.cofrinhos where id = $1`, [id]));
    expect(lido.rows[0].usuario_id).toBe(D);
    await expect(criar(C)).rejects.toThrow(/row-level security/);
    expect((await como(C, () => db.query(`update public.cofrinhos set nome = 'x' where id = $1`, [id]))).affectedRows).toBe(0);
    await expect(como(A, () => db.query(`delete from public.cofrinhos where id = $1`, [id]))).rejects.toThrow(/permission denied/);
    await expect(comoAnon(() => db.query(`select * from public.cofrinhos`))).rejects.toThrow(/permission denied/);
  });

  it("outra empresa não vê nem liga lançamento ao cofrinho", async () => {
    const { id } = (await criar(A, "Carro")).rows[0];
    expect((await como(B, () => db.query(`select 1 from public.cofrinhos where id = $1`, [id]))).rows).toHaveLength(0);
    const outra = `(select id from public.empresas where id <> (select empresa_id from public.cofrinhos where id = '${id}') limit 1)`;
    const alheio = await db.query<{ id: string }>(
      `insert into public.cofrinhos (empresa_id, nome, objetivo_centavos) values (${outra}, 'Alheio', 100) returning id`,
    );
    await expect(como(A, () => inserirTransacao(", cofrinho_id", `, '${alheio.rows[0].id}'`))).rejects.toThrow(/transacoes_cofrinho_fk/);
    expect((await como(A, () => inserirTransacao(", cofrinho_id", `, '${id}'`))).rows).toHaveLength(1);
  });

  it("os avisos trazem onde a semana pesou e o que sobra", async () => {
    const r = await comoAnon(() => db.query<{ d: Record<string, unknown>[] }>(`select public.dados_avisos('segredo-teste') d`));
    expect(r.rows[0].d.length).toBeGreaterThan(0);
    for (const u of r.rows[0].d) {
      expect(u).toHaveProperty("semana_maior");
      expect(typeof u.sobra_do_mes).toBe("number");
      expect(typeof u.a_pagar_no_mes).toBe("number");
    }
  });
});
