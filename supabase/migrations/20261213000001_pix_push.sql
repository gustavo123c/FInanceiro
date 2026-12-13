-- Pix para cobrar (rachar contas) e notificações no celular (Web Push).

-- ============================================================== Pix de quem recebe
-- Tabela à parte (e não em usuarios): a chave Pix só é vista pelo próprio dono, não pela equipe.
create table public.pix_recebedor (
  usuario_id uuid primary key default auth.uid() references public.usuarios (id) on delete cascade,
  chave text not null check (length(chave) between 1 and 77),
  nome text not null check (length(trim(nome)) between 1 and 60),
  cidade text not null check (length(trim(cidade)) between 1 and 40),
  atualizado_em timestamptz not null default now()
);
alter table public.pix_recebedor enable row level security;
create policy "dono gerencia o proprio pix" on public.pix_recebedor for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

-- ============================================================== inscrições de notificação
create table public.inscricoes_push (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  aparelho text check (aparelho is null or length(aparelho) <= 80),
  criado_em timestamptz not null default now()
);
create index inscricoes_push_usuario on public.inscricoes_push (usuario_id);
alter table public.inscricoes_push enable row level security;
create policy "dono ve as proprias inscricoes" on public.inscricoes_push for select to authenticated
  using (usuario_id = (select auth.uid()));
create policy "dono remove as proprias inscricoes" on public.inscricoes_push for delete to authenticated
  using (usuario_id = (select auth.uid()));

-- O mesmo navegador pode ter sido de outra pessoa antes: a inscrição passa a ser de quem está logado.
create function public.registrar_inscricao_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'sem sessão';
  end if;
  delete from public.inscricoes_push where endpoint = p_endpoint;
  insert into public.inscricoes_push (usuario_id, endpoint, p256dh, auth, aparelho)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_aparelho, 80));
end $$;
revoke execute on function public.registrar_inscricao_push(text, text, text, text) from public, anon;
grant execute on function public.registrar_inscricao_push(text, text, text, text) to authenticated;

-- ============================================================== envio diário (cron)
-- Esquema fora da API: guarda o hash do segredo do cron e o que já foi avisado (para não repetir).
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
create table privado.config (chave text primary key, valor text not null);
create table privado.avisos_enviados (
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  chave text not null,
  enviado_em timestamptz not null default now(),
  primary key (usuario_id, chave)
);

create function privado.segredo_ok(p_segredo text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce(
    (select valor from privado.config where chave = 'hash_cron') = encode(sha256(convert_to(coalesce(p_segredo, ''), 'UTF8')), 'hex'),
    false
  );
end $$;

/** Números de cada pessoa com notificação ligada; o servidor monta e envia as mensagens. */
create function public.dados_avisos(p_segredo text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio_mes date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  return (
    select coalesce(jsonb_agg(item), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'usuario_id', u.id,
        'hoje', hoje,
        'inscricoes', (
          select jsonb_agg(jsonb_build_object('endpoint', i.endpoint, 'p256dh', i.p256dh, 'auth', i.auth))
          from public.inscricoes_push i where i.usuario_id = u.id
        ),
        'vencendo', coalesce((
          select jsonb_agg(jsonb_build_object('id', v.id, 'descricao', v.descricao, 'valor', v.valor, 'data', v.data))
          from (
            select r.id, r.descricao, r.valor_centavos as valor, r.proxima_data as data
            from public.recorrencias r
            where r.empresa_id = u.empresa_atual_id and r.ativa and r.tipo = 'saida' and r.proxima_data = hoje + 1
            union all
            select t.id, t.descricao, t.valor_centavos, t.vencimento
            from public.transacoes t
            where t.empresa_id = u.empresa_atual_id and t.tipo = 'saida' and t.vencimento = hoje + 1
              and t.status in ('pendente', 'em_revisao', 'aprovado')
          ) v
        ), '[]'::jsonb),
        'limites', coalesce((
          select jsonb_agg(jsonb_build_object('id', m.id, 'categoria', c.nome, 'limite', m.valor_centavos, 'gasto', g.total))
          from public.metas m
          join public.categorias c on c.id = m.categoria_id
          cross join lateral (
            select coalesce(sum(t.valor_centavos), 0) as total
            from public.transacoes t
            where t.empresa_id = u.empresa_atual_id and t.categoria_id = m.categoria_id and t.tipo = 'saida'
              and t.status <> 'cancelado' and t.data between inicio_mes and hoje
              and not (t.eh_pagamento_fatura and u.modo_cartao = 'por_compra')
          ) g
          where m.empresa_id = u.empresa_atual_id and m.tipo = 'limite_categoria'
            and (m.mes is null or date_trunc('month', m.mes) = inicio_mes)
        ), '[]'::jsonb),
        'semana', (
          select coalesce(sum(t.valor_centavos), 0)
          from public.transacoes t
          where t.empresa_id = u.empresa_atual_id and t.tipo = 'saida' and t.status <> 'cancelado'
            and t.data between hoje - 6 and hoje and not (t.eh_pagamento_fatura and u.modo_cartao = 'por_compra')
        ),
        'semana_anterior', (
          select coalesce(sum(t.valor_centavos), 0)
          from public.transacoes t
          where t.empresa_id = u.empresa_atual_id and t.tipo = 'saida' and t.status <> 'cancelado'
            and t.data between hoje - 13 and hoje - 7 and not (t.eh_pagamento_fatura and u.modo_cartao = 'por_compra')
        )
      ) as item
      from public.usuarios u
      where u.empresa_atual_id is not null
        and exists (select 1 from public.inscricoes_push i where i.usuario_id = u.id)
    ) s
  );
end $$;

/** Marca avisos como enviados; devolve só as chaves que ainda não tinham sido avisadas. */
create function public.registrar_avisos(p_segredo text, p_usuario uuid, p_chaves text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  novas text[];
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  with ins as (
    insert into privado.avisos_enviados (usuario_id, chave)
    select p_usuario, unnest(p_chaves)
    on conflict do nothing
    returning chave
  )
  select coalesce(array_agg(chave), '{}') into novas from ins;
  delete from privado.avisos_enviados where enviado_em < now() - interval '120 days';
  return novas;
end $$;

/** Tira inscrições que o navegador já cancelou (o serviço de push respondeu 404/410). */
create function public.remover_inscricao_push(p_segredo text, p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  delete from public.inscricoes_push where endpoint = p_endpoint;
end $$;

revoke execute on function privado.segredo_ok(text) from public, anon, authenticated;
revoke execute on function public.dados_avisos(text) from public;
revoke execute on function public.registrar_avisos(text, uuid, text[]) from public;
revoke execute on function public.remover_inscricao_push(text, text) from public;
grant execute on function public.dados_avisos(text) to anon, authenticated;
grant execute on function public.registrar_avisos(text, uuid, text[]) to anon, authenticated;
grant execute on function public.remover_inscricao_push(text, text) to anon, authenticated;
-- O hash do segredo é gravado fora da migração (privado.config, chave 'hash_cron').
