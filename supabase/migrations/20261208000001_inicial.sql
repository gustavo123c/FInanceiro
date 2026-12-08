-- Gestão de gastos: esquema inicial.
-- Regras: valores em centavos (bigint, sempre > 0); toda linha pertence a um usuário;
-- RLS em todas as tabelas; chaves estrangeiras compostas (usuario_id, id) impedem
-- que uma transação aponte para a categoria/pessoa/conta de outro usuário.

create type public.tipo_movimento as enum ('entrada', 'saida', 'investimento', 'transferencia');
create type public.forma_pagamento as enum ('pix', 'debito', 'credito', 'dinheiro', 'boleto', 'outro');
create type public.origem_lancamento as enum ('manual', 'print', 'extrato', 'recorrencia');
create type public.tipo_conta as enum ('corrente', 'cartao', 'carteira', 'investimento');
create type public.modo_cartao as enum ('por_compra', 'so_fatura');

-- Perfil e preferências ----------------------------------------------------------
create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text,
  modo_cartao public.modo_cartao not null default 'por_compra',
  apagar_originais boolean not null default false,
  onboarding_ok boolean not null default false,
  criado_em timestamptz not null default now()
);

create table public.contas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  tipo public.tipo_conta not null default 'corrente',
  banco text,
  cor text,
  arquivada boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (usuario_id, id)
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  nome_normalizado text not null,
  cor text not null default '#94a3b8',
  icone text not null default 'circle-ellipsis',
  ordem int not null default 0,
  criado_em timestamptz not null default now(),
  unique (usuario_id, id),
  unique (usuario_id, nome_normalizado)
);

create table public.pessoas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  nome_normalizado text not null,
  apelidos text[] not null default '{}',
  criado_em timestamptz not null default now(),
  unique (usuario_id, id),
  unique (usuario_id, nome_normalizado)
);

create table public.importacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  tipo text not null check (tipo in ('print', 'extrato')),
  arquivo_path text,
  nome_arquivo text,
  mime text,
  tipo_documento text check (tipo_documento in ('comprovante', 'extrato_conta', 'fatura_cartao', 'nota_fiscal', 'outro')),
  banco_detectado text,
  status text not null default 'enviado' check (status in ('enviado', 'processando', 'revisao', 'concluido', 'erro', 'desfeito')),
  itens_extraidos int not null default 0,
  itens_salvos int not null default 0,
  erro text,
  criado_em timestamptz not null default now(),
  unique (usuario_id, id)
);

create table public.recorrencias (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  descricao text not null,
  tipo public.tipo_movimento not null,
  valor_centavos bigint not null check (valor_centavos > 0),
  categoria_id uuid,
  pessoa_id uuid,
  conta_id uuid,
  forma_pagamento public.forma_pagamento,
  frequencia text not null default 'mensal' check (frequencia in ('semanal', 'mensal', 'anual')),
  dia int check (dia between 1 and 31),
  proxima_data date not null,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (usuario_id, id),
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete set null (categoria_id),
  foreign key (usuario_id, pessoa_id) references public.pessoas (usuario_id, id) on delete set null (pessoa_id),
  foreign key (usuario_id, conta_id) references public.contas (usuario_id, id) on delete set null (conta_id)
);

-- Transações -------------------------------------------------------------------
create table public.transacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  tipo public.tipo_movimento not null,
  valor_centavos bigint not null check (valor_centavos > 0),
  data date, -- null = data pendente (o app pede ao usuário)
  descricao text not null check (length(trim(descricao)) > 0),
  descricao_normalizada text not null,
  conta_id uuid,
  conta_destino_id uuid,
  categoria_id uuid,
  pessoa_id uuid,
  forma_pagamento public.forma_pagamento,
  origem public.origem_lancamento not null default 'manual',
  importacao_id uuid,
  arquivo_path text,
  reembolso_de_id uuid,
  eh_pagamento_fatura boolean not null default false,
  recorrencia_id uuid,
  chave_dedup text not null,
  confianca real check (confianca between 0 and 1),
  observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, id),
  foreign key (usuario_id, conta_id) references public.contas (usuario_id, id) on delete set null (conta_id),
  foreign key (usuario_id, conta_destino_id) references public.contas (usuario_id, id) on delete set null (conta_destino_id),
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete set null (categoria_id),
  foreign key (usuario_id, pessoa_id) references public.pessoas (usuario_id, id) on delete set null (pessoa_id),
  foreign key (usuario_id, importacao_id) references public.importacoes (usuario_id, id) on delete set null (importacao_id),
  foreign key (usuario_id, reembolso_de_id) references public.transacoes (usuario_id, id) on delete set null (reembolso_de_id),
  foreign key (usuario_id, recorrencia_id) references public.recorrencias (usuario_id, id) on delete set null (recorrencia_id),
  check (reembolso_de_id is null or tipo = 'entrada'),
  check (not eh_pagamento_fatura or tipo in ('saida', 'transferencia'))
);

create index transacoes_usuario_data on public.transacoes (usuario_id, data desc);
create index transacoes_usuario_dedup on public.transacoes (usuario_id, chave_dedup);
create index transacoes_usuario_categoria on public.transacoes (usuario_id, categoria_id);
create index transacoes_usuario_pessoa on public.transacoes (usuario_id, pessoa_id);

create table public.importacao_itens (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  importacao_id uuid not null,
  dados jsonb not null,
  avisos text[] not null default '{}',
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'rejeitado')),
  transacao_id uuid,
  criado_em timestamptz not null default now(),
  foreign key (usuario_id, importacao_id) references public.importacoes (usuario_id, id) on delete cascade,
  foreign key (usuario_id, transacao_id) references public.transacoes (usuario_id, id) on delete set null (transacao_id)
);

-- O app aprende: "Bar" → Lazer depois que o usuário corrigiu uma vez.
create table public.regras_categorizacao (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  padrao text not null check (length(padrao) > 0), -- descrição normalizada
  categoria_id uuid,
  pessoa_id uuid,
  vezes_aplicada int not null default 0,
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, padrao),
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete cascade,
  foreign key (usuario_id, pessoa_id) references public.pessoas (usuario_id, id) on delete set null (pessoa_id)
);

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  tipo text not null check (tipo in ('limite_categoria', 'guardar', 'investir')),
  categoria_id uuid,
  valor_centavos bigint not null check (valor_centavos > 0),
  mes date, -- null = vale para todo mês
  criado_em timestamptz not null default now(),
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete cascade,
  check (tipo <> 'limite_categoria' or categoria_id is not null)
);

-- RLS: cada usuário só vê e altera as próprias linhas ----------------------------
alter table public.usuarios enable row level security;
create policy "usuario ve o proprio perfil" on public.usuarios
  for select to authenticated using (id = (select auth.uid()));
create policy "usuario altera o proprio perfil" on public.usuarios
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['contas', 'categorias', 'pessoas', 'importacoes', 'recorrencias', 'transacoes',
                           'importacao_itens', 'regras_categorizacao', 'metas']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "dono" on public.%I for all to authenticated
         using (usuario_id = (select auth.uid()))
         with check (usuario_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Novo usuário: cria perfil, conta principal e categorias padrão -------------------
create function public.criar_padroes_do_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.usuarios (id, nome) values (new.id, split_part(coalesce(new.email, ''), '@', 1));
  insert into public.contas (usuario_id, nome, tipo) values (new.id, 'Conta principal', 'corrente');
  insert into public.categorias (usuario_id, nome, nome_normalizado, cor, icone, ordem)
  select new.id, c.nome, c.norm, c.cor, c.icone, c.ordem
  from (values
    ('Alimentação', 'alimentacao', '#f59e0b', 'utensils', 1),
    ('Transporte', 'transporte', '#6366f1', 'car', 2),
    ('Combustível', 'combustivel', '#ef4444', 'fuel', 3),
    ('Lazer', 'lazer', '#ec4899', 'party-popper', 4),
    ('Assinaturas', 'assinaturas', '#8b5cf6', 'repeat', 5),
    ('Moradia', 'moradia', '#0ea5e9', 'home', 6),
    ('Saúde', 'saude', '#10b981', 'heart-pulse', 7),
    ('Educação', 'educacao', '#14b8a6', 'graduation-cap', 8),
    ('Compras', 'compras', '#f97316', 'shopping-bag', 9),
    ('Cartão de crédito', 'cartao de credito', '#64748b', 'credit-card', 10),
    ('Transferência para pessoas', 'transferencia para pessoas', '#a855f7', 'users', 11),
    ('Outros', 'outros', '#94a3b8', 'circle-ellipsis', 12)
  ) as c(nome, norm, cor, icone, ordem);
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_padroes_do_usuario();

-- "Excluir minha conta e todos os meus dados" (cascata a partir de auth.users)
create function public.excluir_minha_conta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;
revoke all on function public.criar_padroes_do_usuario() from public, anon, authenticated;

create function public.tocar_atualizado_em()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger transacoes_atualizado_em before update on public.transacoes
  for each row execute function public.tocar_atualizado_em();
