-- Multiempresa (SaaS): cada dado pertence a uma EMPRESA, não mais a um usuário.
--
-- * empresas + membros (papéis admin / editor / visualizador);
-- * cada usuário trabalha numa "empresa atual" (usuarios.empresa_atual_id). O RLS filtra
--   tudo por ela, então uma empresa nunca vê dados de outra e o app não precisa repetir filtros;
-- * usuario_id continua nas tabelas como "quem criou" (autor);
-- * lançamentos ganham fluxo de equipe: status, prioridade, responsável, vencimento e centro de custo;
-- * comentários por lançamento e auditoria automática (quem alterou o quê e quando);
-- * estrutura de planos/assinatura pronta para cobrança futura.
--
-- Dados existentes: cada usuário vira administrador de uma empresa própria com os mesmos dados.
-- Nada é apagado.

-- ============================================================== planos e empresas
create table public.planos (
  id text primary key,
  nome text not null,
  preco_mensal_centavos bigint not null default 0 check (preco_mensal_centavos >= 0),
  limite_membros int, -- null = ilimitado
  limite_lancamentos_mes int,
  ativo boolean not null default true
);

insert into public.planos (id, nome, preco_mensal_centavos, limite_membros, limite_lancamentos_mes) values
  ('gratuito', 'Gratuito', 0, 2, 300),
  ('equipe', 'Equipe', 9900, 10, null),
  ('empresa', 'Empresa', 29900, null, null);

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  documento text, -- CNPJ, opcional
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  moeda text not null default 'BRL' check (moeda ~ '^[A-Z]{3}$'),
  plano_id text not null default 'gratuito' references public.planos (id),
  assinatura_status text not null default 'ativa' check (assinatura_status in ('teste', 'ativa', 'atrasada', 'cancelada')),
  assinatura_fim date,
  criado_em timestamptz not null default now()
);

create type public.papel_membro as enum ('admin', 'editor', 'visualizador');

create table public.membros (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  papel public.papel_membro not null default 'visualizador',
  cargo text check (cargo is null or length(cargo) <= 60),
  criado_em timestamptz not null default now(),
  primary key (empresa_id, usuario_id)
);
create index membros_usuario on public.membros (usuario_id);

alter table public.usuarios add column empresa_atual_id uuid references public.empresas (id) on delete set null;

-- ============================================================== funções de acesso
-- security definer + search_path vazio: leem membros sem cair no próprio RLS (sem recursão).

/** Empresa em que o usuário está trabalhando, desde que ainda seja membro dela. */
create function public.empresa_atual()
returns uuid language sql stable security definer set search_path = '' as $$
  select u.empresa_atual_id
  from public.usuarios u
  join public.membros m on m.empresa_id = u.empresa_atual_id and m.usuario_id = u.id
  where u.id = auth.uid()
$$;

create function public.papel_atual()
returns public.papel_membro language sql stable security definer set search_path = '' as $$
  select m.papel
  from public.usuarios u
  join public.membros m on m.empresa_id = u.empresa_atual_id and m.usuario_id = u.id
  where u.id = auth.uid()
$$;

create function public.pode_editar()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_atual() in ('admin', 'editor'), false)
$$;

create function public.eh_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_atual() = 'admin', false)
$$;

create function public.eh_membro(empresa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membros where empresa_id = empresa and usuario_id = auth.uid())
$$;

-- ============================================================== empresa_id nas tabelas de dados
do $$
declare t text;
begin
  foreach t in array array['contas', 'categorias', 'pessoas', 'importacoes', 'recorrencias', 'transacoes',
                           'importacao_itens', 'regras_categorizacao', 'metas']
  loop
    execute format('alter table public.%I add column empresa_id uuid references public.empresas (id) on delete cascade', t);
  end loop;
end $$;

-- Uma empresa por usuário existente, com ele como admin.
create temporary table _migracao_empresa as
  select u.id as usuario_id, gen_random_uuid() as empresa_id, coalesce(nullif(trim(u.nome), ''), 'Minha empresa') as nome
  from public.usuarios u;

insert into public.empresas (id, nome) select empresa_id, nome from _migracao_empresa;
insert into public.membros (empresa_id, usuario_id, papel) select empresa_id, usuario_id, 'admin' from _migracao_empresa;
update public.usuarios u set empresa_atual_id = m.empresa_id from _migracao_empresa m where m.usuario_id = u.id;

do $$
declare t text;
begin
  foreach t in array array['contas', 'categorias', 'pessoas', 'importacoes', 'recorrencias', 'transacoes',
                           'importacao_itens', 'regras_categorizacao', 'metas']
  loop
    execute format('update public.%I x set empresa_id = m.empresa_id from _migracao_empresa m where m.usuario_id = x.usuario_id', t);
    execute format('alter table public.%I alter column empresa_id set not null', t);
    execute format('alter table public.%I alter column empresa_id set default public.empresa_atual()', t);
    -- O autor pode sair da empresa (ou excluir a conta) sem levar os dados da empresa junto.
    execute format('alter table public.%I alter column usuario_id drop not null', t);
  end loop;
end $$;

drop table _migracao_empresa;

-- ============================================================== chaves: de (usuario_id, id) para (empresa_id, id)
-- Antes, uma transação só podia apontar para a categoria do MESMO usuário. Agora, da mesma empresa.
do $$
declare r record;
begin
  -- 1) remove as FKs compostas antigas e a FK de autor (que apagava em cascata)
  for r in
    select c.conname, c.conrelid::regclass::text as tabela
    from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and c.conrelid in ('public.contas'::regclass, 'public.categorias'::regclass, 'public.pessoas'::regclass,
        'public.importacoes'::regclass, 'public.recorrencias'::regclass, 'public.transacoes'::regclass,
        'public.importacao_itens'::regclass, 'public.regras_categorizacao'::regclass, 'public.metas'::regclass)
      and exists (select 1 from unnest(c.conkey) k join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k
                  where a.attname = 'usuario_id')
  loop
    execute format('alter table %s drop constraint %I', r.tabela, r.conname);
  end loop;
end $$;

-- 2) unicidades por empresa
alter table public.contas drop constraint contas_usuario_id_id_key;
alter table public.categorias drop constraint categorias_usuario_id_id_key;
alter table public.categorias drop constraint categorias_usuario_id_nome_normalizado_key;
alter table public.pessoas drop constraint pessoas_usuario_id_id_key;
alter table public.pessoas drop constraint pessoas_usuario_id_nome_normalizado_key;
alter table public.importacoes drop constraint importacoes_usuario_id_id_key;
alter table public.recorrencias drop constraint recorrencias_usuario_id_id_key;
alter table public.transacoes drop constraint transacoes_usuario_id_id_key;
alter table public.regras_categorizacao drop constraint regras_categorizacao_usuario_id_padrao_key;

alter table public.contas add constraint contas_empresa_id_key unique (empresa_id, id);
alter table public.categorias add constraint categorias_empresa_id_key unique (empresa_id, id);
alter table public.categorias add constraint categorias_empresa_nome_key unique (empresa_id, nome_normalizado);
alter table public.pessoas add constraint pessoas_empresa_id_key unique (empresa_id, id);
alter table public.pessoas add constraint pessoas_empresa_nome_key unique (empresa_id, nome_normalizado);
alter table public.importacoes add constraint importacoes_empresa_id_key unique (empresa_id, id);
alter table public.recorrencias add constraint recorrencias_empresa_id_key unique (empresa_id, id);
alter table public.transacoes add constraint transacoes_empresa_id_key unique (empresa_id, id);
alter table public.regras_categorizacao add constraint regras_empresa_padrao_key unique (empresa_id, padrao);

-- 3) autor: some o usuário, fica o dado
do $$
declare t text;
begin
  foreach t in array array['contas', 'categorias', 'pessoas', 'importacoes', 'recorrencias', 'transacoes',
                           'importacao_itens', 'regras_categorizacao', 'metas']
  loop
    execute format('alter table public.%I add constraint %I foreign key (usuario_id) references public.usuarios (id) on delete set null',
                   t, t || '_autor_fk');
  end loop;
end $$;

-- 4) centros de custo (novo)
create table public.centros_custo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  nome text not null check (length(trim(nome)) between 1 and 60),
  codigo text check (codigo is null or length(codigo) <= 20),
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nome)
);

-- 5) fluxo de equipe nos lançamentos
create type public.status_lancamento as enum ('pendente', 'em_revisao', 'aprovado', 'pago', 'cancelado');
create type public.prioridade_lancamento as enum ('baixa', 'media', 'alta', 'urgente');

alter table public.transacoes
  add column status public.status_lancamento not null default 'pago',
  add column prioridade public.prioridade_lancamento not null default 'media',
  add column responsavel_id uuid,
  add column vencimento date,
  add column centro_custo_id uuid;

-- 6) FKs novas, sempre dentro da mesma empresa
alter table public.recorrencias
  add constraint recorrencias_categoria_fk foreign key (empresa_id, categoria_id) references public.categorias (empresa_id, id) on delete set null (categoria_id),
  add constraint recorrencias_pessoa_fk foreign key (empresa_id, pessoa_id) references public.pessoas (empresa_id, id) on delete set null (pessoa_id),
  add constraint recorrencias_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete set null (conta_id);

alter table public.transacoes
  add constraint transacoes_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete set null (conta_id),
  add constraint transacoes_conta_destino_fk foreign key (empresa_id, conta_destino_id) references public.contas (empresa_id, id) on delete set null (conta_destino_id),
  add constraint transacoes_categoria_fk foreign key (empresa_id, categoria_id) references public.categorias (empresa_id, id) on delete set null (categoria_id),
  add constraint transacoes_pessoa_fk foreign key (empresa_id, pessoa_id) references public.pessoas (empresa_id, id) on delete set null (pessoa_id),
  add constraint transacoes_importacao_fk foreign key (empresa_id, importacao_id) references public.importacoes (empresa_id, id) on delete set null (importacao_id),
  add constraint transacoes_reembolso_fk foreign key (empresa_id, reembolso_de_id) references public.transacoes (empresa_id, id) on delete set null (reembolso_de_id),
  add constraint transacoes_recorrencia_fk foreign key (empresa_id, recorrencia_id) references public.recorrencias (empresa_id, id) on delete set null (recorrencia_id),
  add constraint transacoes_centro_custo_fk foreign key (empresa_id, centro_custo_id) references public.centros_custo (empresa_id, id) on delete set null (centro_custo_id),
  -- responsável precisa ser membro da empresa; se sair, o lançamento fica sem responsável
  add constraint transacoes_responsavel_fk foreign key (empresa_id, responsavel_id) references public.membros (empresa_id, usuario_id) on delete set null (responsavel_id);

alter table public.importacao_itens
  add constraint importacao_itens_importacao_fk foreign key (empresa_id, importacao_id) references public.importacoes (empresa_id, id) on delete cascade,
  add constraint importacao_itens_transacao_fk foreign key (empresa_id, transacao_id) references public.transacoes (empresa_id, id) on delete set null (transacao_id);

alter table public.regras_categorizacao
  add constraint regras_categoria_fk foreign key (empresa_id, categoria_id) references public.categorias (empresa_id, id) on delete cascade,
  add constraint regras_pessoa_fk foreign key (empresa_id, pessoa_id) references public.pessoas (empresa_id, id) on delete set null (pessoa_id);

alter table public.metas
  add constraint metas_categoria_fk foreign key (empresa_id, categoria_id) references public.categorias (empresa_id, id) on delete cascade;

-- 7) índices: toda consulta filtra por empresa
drop index if exists public.transacoes_usuario_data;
drop index if exists public.transacoes_usuario_dedup;
drop index if exists public.transacoes_usuario_categoria;
drop index if exists public.transacoes_usuario_pessoa;
drop index if exists public.transacoes_usuario_importacao;
create index transacoes_empresa_data on public.transacoes (empresa_id, data desc, criado_em desc);
create index transacoes_empresa_criado on public.transacoes (empresa_id, criado_em desc);
create index transacoes_empresa_dedup on public.transacoes (empresa_id, chave_dedup);
create index transacoes_empresa_categoria on public.transacoes (empresa_id, categoria_id);
create index transacoes_empresa_pessoa on public.transacoes (empresa_id, pessoa_id);
create index transacoes_empresa_importacao on public.transacoes (empresa_id, importacao_id);
create index transacoes_empresa_status on public.transacoes (empresa_id, status) where status <> 'pago';
create index transacoes_empresa_responsavel on public.transacoes (empresa_id, responsavel_id);
create index transacoes_descricao_busca on public.transacoes (empresa_id, descricao_normalizada text_pattern_ops);
create index contas_empresa on public.contas (empresa_id);
create index pessoas_empresa on public.pessoas (empresa_id);
create index recorrencias_empresa on public.recorrencias (empresa_id, proxima_data);
create index metas_empresa on public.metas (empresa_id);
create index importacoes_empresa on public.importacoes (empresa_id);
create index importacao_itens_empresa on public.importacao_itens (empresa_id, importacao_id);

-- ============================================================== comentários
create table public.comentarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  transacao_id uuid not null,
  autor_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 2000),
  criado_em timestamptz not null default now(),
  foreign key (empresa_id, transacao_id) references public.transacoes (empresa_id, id) on delete cascade
);
create index comentarios_transacao on public.comentarios (empresa_id, transacao_id, criado_em);

-- ============================================================== auditoria
create table public.auditoria (
  id bigint generated always as identity primary key,
  -- Sem chaves estrangeiras de propósito: o registro sobrevive à exclusão de quem alterou
  -- (e é gravado até durante a exclusão em cascata de uma empresa).
  empresa_id uuid not null,
  usuario_id uuid,
  tabela text not null,
  registro_id uuid,
  acao text not null check (acao in ('criou', 'alterou', 'excluiu')),
  antes jsonb,
  depois jsonb,
  criado_em timestamptz not null default now()
);
create index auditoria_empresa on public.auditoria (empresa_id, criado_em desc);
create index auditoria_registro on public.auditoria (empresa_id, registro_id, criado_em desc);

/** Grava quem mudou o quê. Em "alterou" guarda só as colunas que mudaram. */
create function public.registrar_auditoria()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  -- empresas não têm empresa_id (é o próprio id); membros não têm id (usa o usuario_id)
  empresa uuid := coalesce(depois ->> 'empresa_id', antes ->> 'empresa_id', depois ->> 'id', antes ->> 'id')::uuid;
  registro uuid := coalesce(depois ->> 'id', antes ->> 'id', depois ->> 'usuario_id', antes ->> 'usuario_id')::uuid;
  chave text;
begin
  if tg_op = 'UPDATE' then
    for chave in select jsonb_object_keys(depois) loop
      if antes -> chave = depois -> chave or chave in ('atualizado_em', 'descricao_normalizada', 'chave_dedup') then
        antes := antes - chave;
        depois := depois - chave;
      end if;
    end loop;
    if depois = '{}'::jsonb then return new; end if;
  end if;
  insert into public.auditoria (empresa_id, usuario_id, tabela, registro_id, acao, antes, depois)
  values (
    empresa,
    auth.uid(),
    tg_table_name,
    registro,
    case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'alterou' else 'excluiu' end,
    antes,
    depois
  );
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['transacoes', 'categorias', 'contas', 'centros_custo', 'recorrencias', 'metas', 'membros', 'empresas']
  loop
    execute format('create trigger auditar after insert or update or delete on public.%I
                    for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

-- ============================================================== RLS
-- Remove as políticas "dono" (por usuário) e cria as por empresa atual + papel.
do $$
declare t text;
begin
  foreach t in array array['contas', 'categorias', 'pessoas', 'importacoes', 'recorrencias', 'transacoes',
                           'importacao_itens', 'regras_categorizacao', 'metas', 'centros_custo', 'comentarios']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format('create policy "ler da empresa atual" on public.%I for select to authenticated
                    using (empresa_id = (select public.empresa_atual()))', t);
    if t <> 'comentarios' then
      execute format('create policy "editar na empresa atual" on public.%I for all to authenticated
                      using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
                      with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))', t);
    end if;
  end loop;
end $$;

-- Comentários: qualquer membro comenta (inclusive visualizador); só o autor ou um admin apaga.
create policy "comentar na empresa atual" on public.comentarios for insert to authenticated
  with check (empresa_id = (select public.empresa_atual()) and autor_id = (select auth.uid()));
create policy "apagar o proprio comentario" on public.comentarios for delete to authenticated
  using (empresa_id = (select public.empresa_atual()) and (autor_id = (select auth.uid()) or (select public.eh_admin())));

-- Empresas: membros leem; admin altera (nome, logo, moeda). Plano e assinatura só pelo servidor.
alter table public.empresas enable row level security;
create policy "membro le a empresa" on public.empresas for select to authenticated using ((select public.eh_membro(id)));
create policy "admin altera a empresa" on public.empresas for update to authenticated
  using (id = (select public.empresa_atual()) and (select public.eh_admin()))
  with check (id = (select public.empresa_atual()) and (select public.eh_admin()));
revoke update on public.empresas from authenticated;
grant update (nome, documento, logo_url, moeda) on public.empresas to authenticated;

-- Membros: todos da empresa veem a equipe; só admin muda papel ou remove.
alter table public.membros enable row level security;
create policy "membro ve a equipe" on public.membros for select to authenticated
  using (empresa_id = (select public.empresa_atual()) or usuario_id = (select auth.uid()));
create policy "admin altera papeis" on public.membros for update to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.eh_admin()))
  with check (empresa_id = (select public.empresa_atual()) and (select public.eh_admin()));
create policy "admin remove membros" on public.membros for delete to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.eh_admin()));

-- Perfil: o próprio, e o nome dos colegas da empresa atual (para avatares e responsáveis).
drop policy if exists "usuario ve o proprio perfil" on public.usuarios;
create policy "ve o proprio perfil e a equipe" on public.usuarios for select to authenticated
  using (id = (select auth.uid()) or exists (
    select 1 from public.membros m where m.usuario_id = usuarios.id and m.empresa_id = (select public.empresa_atual())));
-- empresa_atual_id só muda por trocar_empresa()
revoke update on public.usuarios from authenticated;
grant update (nome, modo_cartao, apagar_originais, onboarding_ok, cartao_dia_fechamento, cartao_dia_vencimento)
  on public.usuarios to authenticated;

-- Auditoria: só admins leem o log completo; editores e visualizadores veem o histórico de lançamentos.
alter table public.auditoria enable row level security;
create policy "historico da empresa" on public.auditoria for select to authenticated
  using (empresa_id = (select public.empresa_atual()) and ((select public.eh_admin()) or tabela = 'transacoes'));

alter table public.planos enable row level security;
create policy "planos sao publicos" on public.planos for select to authenticated using (ativo);

-- Nunca deixa a empresa sem administrador.
create function public.manter_um_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.papel = 'admin' and (tg_op = 'DELETE' or new.papel <> 'admin')
     and exists (select 1 from public.empresas where id = old.empresa_id)
     and not exists (select 1 from public.membros where empresa_id = old.empresa_id and papel = 'admin' and usuario_id <> old.usuario_id) then
    raise exception 'A empresa precisa de pelo menos um administrador.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger manter_um_admin before update or delete on public.membros
  for each row execute function public.manter_um_admin();

-- ============================================================== funções chamadas pelo app
/** Troca a empresa de trabalho (só para uma em que o usuário é membro). */
create function public.trocar_empresa(empresa uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_membro(empresa) then
    raise exception 'Você não faz parte dessa empresa.' using errcode = '42501';
  end if;
  update public.usuarios set empresa_atual_id = empresa where id = auth.uid();
end;
$$;

/** Cria uma empresa nova com as categorias padrão e o usuário como admin. */
create function public.criar_empresa(nome_empresa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare nova uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  insert into public.empresas (nome) values (trim(nome_empresa)) returning id into nova;
  insert into public.membros (empresa_id, usuario_id, papel) values (nova, auth.uid(), 'admin');
  perform public.criar_padroes_da_empresa(nova, auth.uid());
  update public.usuarios set empresa_atual_id = nova where id = auth.uid();
  return nova;
end;
$$;

create function public.criar_padroes_da_empresa(empresa uuid, autor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.contas (empresa_id, usuario_id, nome, tipo) values (empresa, autor, 'Conta principal', 'corrente');
  insert into public.categorias (empresa_id, usuario_id, nome, nome_normalizado, cor, icone, ordem)
  select empresa, autor, c.nome, c.norm, public.cor_padrao_categoria(c.norm), c.icone, c.ordem
  from (values
    ('Alimentação', 'alimentacao', 'utensils', 1),
    ('Transporte', 'transporte', 'car', 2),
    ('Combustível', 'combustivel', 'fuel', 3),
    ('Lazer', 'lazer', 'party-popper', 4),
    ('Assinaturas', 'assinaturas', 'repeat', 5),
    ('Moradia', 'moradia', 'home', 6),
    ('Saúde', 'saude', 'heart-pulse', 7),
    ('Educação', 'educacao', 'graduation-cap', 8),
    ('Compras', 'compras', 'shopping-bag', 9),
    ('Cartão de crédito', 'cartao de credito', 'credit-card', 10),
    ('Transferência para pessoas', 'transferencia para pessoas', 'users', 11),
    ('Outros', 'outros', 'circle-ellipsis', 12)
  ) as c(nome, norm, icone, ordem);
end;
$$;

/**
 * Novo usuário no Auth:
 * - criado por um admin (app_metadata.empresa_id + papel, que só o servidor consegue definir):
 *   entra direto como membro daquela empresa;
 * - senão: ganha uma empresa própria, como admin.
 */
create or replace function public.criar_padroes_do_usuario()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  convite uuid := nullif(new.raw_app_meta_data ->> 'empresa_id', '')::uuid;
  v_papel public.papel_membro := coalesce(nullif(new.raw_app_meta_data ->> 'papel', ''), 'visualizador')::public.papel_membro;
  nova uuid;
begin
  insert into public.usuarios (id, nome, onboarding_ok)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(coalesce(new.email, ''), '@', 1)), convite is not null);
  if convite is not null and exists (select 1 from public.empresas where id = convite) then
    insert into public.membros (empresa_id, usuario_id, papel, cargo)
    values (convite, new.id, v_papel, nullif(new.raw_app_meta_data ->> 'cargo', ''));
    update public.usuarios set empresa_atual_id = convite where id = new.id;
  else
    insert into public.empresas (nome) values ('Minha empresa') returning id into nova;
    insert into public.membros (empresa_id, usuario_id, papel) values (nova, new.id, 'admin');
    perform public.criar_padroes_da_empresa(nova, new.id);
    update public.usuarios set empresa_atual_id = nova where id = new.id;
  end if;
  return new;
end;
$$;

/**
 * "Excluir minha conta": sai de todas as empresas. Empresas em que ele era o único membro
 * são apagadas junto; se for o único admin de uma empresa com outras pessoas, recusa.
 */
create or replace function public.excluir_minha_conta()
returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid();
begin
  if eu is null then raise exception 'não autenticado'; end if;
  if exists (
    select 1 from public.membros m
    where m.usuario_id = eu and m.papel = 'admin'
      and exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu)
      and not exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu and o.papel = 'admin')
  ) then
    raise exception 'Você é o único administrador de uma empresa com outros membros. Passe a administração para alguém antes.'
      using errcode = 'P0001';
  end if;
  delete from public.empresas e
  where exists (select 1 from public.membros m where m.empresa_id = e.id and m.usuario_id = eu)
    and not exists (select 1 from public.membros m where m.empresa_id = e.id and m.usuario_id <> eu);
  delete from auth.users where id = eu;
end;
$$;

revoke all on function public.empresa_atual(), public.papel_atual(), public.pode_editar(), public.eh_admin(),
  public.eh_membro(uuid) from public, anon;
grant execute on function public.empresa_atual(), public.papel_atual(), public.pode_editar(), public.eh_admin(),
  public.eh_membro(uuid) to authenticated;
revoke all on function public.trocar_empresa(uuid), public.criar_empresa(text), public.excluir_minha_conta() from public, anon;
grant execute on function public.trocar_empresa(uuid), public.criar_empresa(text), public.excluir_minha_conta() to authenticated;
revoke all on function public.criar_padroes_da_empresa(uuid, uuid), public.criar_padroes_do_usuario(),
  public.registrar_auditoria(), public.manter_um_admin() from public, anon, authenticated;
