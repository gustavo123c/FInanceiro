-- Redesign: cartão com fechamento/vencimento, categorias arquiváveis, hora do lançamento,
-- metas com nome e prazo, e cores de categoria testadas para daltonismo.

alter table public.usuarios
  add column if not exists cartao_dia_fechamento int check (cartao_dia_fechamento between 1 and 31),
  add column if not exists cartao_dia_vencimento int check (cartao_dia_vencimento between 1 and 31);

alter table public.categorias add column if not exists arquivada boolean not null default false;
alter table public.contas add column if not exists dia_vencimento int check (dia_vencimento between 1 and 31);
alter table public.transacoes add column if not exists hora time;

alter table public.metas
  add column if not exists nome text,
  add column if not exists prazo date;

-- Paleta de categorias (mesma luminância, ordem validada para daltonismo nos 8 primeiros tons)
create or replace function public.cor_padrao_categoria(nome_normalizado text)
returns text language sql immutable set search_path = '' as $$
  select case nome_normalizado
    when 'transporte' then '#338ced'
    when 'combustivel' then '#e76624'
    when 'moradia' then '#00a888'
    when 'alimentacao' then '#d28e05'
    when 'lazer' then '#e24d8b'
    when 'saude' then '#0aac23'
    when 'assinaturas' then '#9887ef'
    when 'compras' then '#eb6263'
    when 'educacao' then '#6aabf1'
    when 'transferencia para pessoas' then '#b39cf5'
    when 'cartao de credito' then '#8b93a1'
    else '#6b717c'
  end
$$;

update public.categorias set cor = public.cor_padrao_categoria(nome_normalizado)
where nome_normalizado in ('transporte','combustivel','moradia','alimentacao','lazer','saude','assinaturas','compras',
  'educacao','transferencia para pessoas','cartao de credito','outros');

create or replace function public.criar_padroes_do_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.usuarios (id, nome) values (new.id, split_part(coalesce(new.email, ''), '@', 1));
  insert into public.contas (usuario_id, nome, tipo) values (new.id, 'Conta principal', 'corrente');
  insert into public.categorias (usuario_id, nome, nome_normalizado, cor, icone, ordem)
  select new.id, c.nome, c.norm, public.cor_padrao_categoria(c.norm), c.icone, c.ordem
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
  return new;
end;
$$;

revoke all on function public.criar_padroes_do_usuario() from public, anon, authenticated;
revoke all on function public.cor_padrao_categoria(text) from public, anon;
