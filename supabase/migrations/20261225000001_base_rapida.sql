-- Base mais rápida e conta recuperável: índices nas chaves estrangeiras, uma regra de acesso por operação, uma consulta
-- só para abrir o site, códigos de recuperação das duas etapas e uma função para saber se o banco responde.
-- Nada aqui muda dados: só acrescenta. O site antigo continua funcionando com o banco novo.

-- ============================================================== 1) índices
-- Toda chave estrangeira com índice: sem ele, apagar ou arquivar um cadastro varre a tabela inteira de lançamentos.
do $$
declare r record;
begin
  for r in
    select n.nspname as esquema, c.relname as tabela, a.colunas, a.nomes
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral (
      select string_agg(quote_ident(x.attname), ', ' order by u.ord) as colunas, string_agg(x.attname, '_' order by u.ord) as nomes
      from unnest(k.conkey) with ordinality u(num, ord)
      join pg_attribute x on x.attrelid = k.conrelid and x.attnum = u.num
    ) a
    where k.contype = 'f' and n.nspname in ('public', 'privado')
      and not exists (
        select 1 from pg_index i
        where i.indrelid = k.conrelid
          and (i.indkey::int2[])[0:cardinality(k.conkey) - 1] @> k.conkey
      )
    order by 1, 2, 4
  loop
    execute format('create index if not exists %I on %I.%I (%s)', left('fk_' || r.tabela || '_' || r.nomes, 63), r.esquema, r.tabela, r.colunas);
  end loop;
end $$;

alter table privado.tentativas_login add column id bigint generated always as identity primary key;
alter table privado.cadastros_sem_segredo add column id bigint generated always as identity primary key;

-- ============================================================== 2) regras de acesso
-- "editar" valia também para leitura: cada linha lida passava por duas regras. Agora é uma por operação, com o mesmo efeito.
do $$
declare p record;
begin
  for p in select tablename, qual, with_check from pg_policies where schemaname = 'public' and policyname = 'editar na empresa atual' loop
    execute format('drop policy "editar na empresa atual" on public.%I', p.tablename);
    execute format('create policy "criar na empresa atual" on public.%I for insert to authenticated with check (%s)', p.tablename, coalesce(p.with_check, p.qual));
    execute format('create policy "alterar na empresa atual" on public.%I for update to authenticated using (%s) with check (%s)',
      p.tablename, p.qual, coalesce(p.with_check, p.qual));
    execute format('create policy "apagar na empresa atual" on public.%I for delete to authenticated using (%s)', p.tablename, p.qual);
  end loop;
  -- As duas etapas eram conferidas de novo a cada linha; com o "select" em volta, uma vez por consulta.
  for p in select tablename from pg_policies where schemaname = 'public' and policyname = 'exige_duas_etapas' loop
    execute format('alter policy exige_duas_etapas on public.%I using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', p.tablename);
  end loop;
end $$;

-- ============================================================== 3) abrir o site com uma consulta
/** Tudo o que o topo, o menu e a janela de lançar precisam. Roda com as permissões de quem chama: o RLS continua valendo. */
create function public.dados_do_site(p_hoje date)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'cor', c.cor, 'icone', c.icone, 'arquivada', c.arquivada)
                     order by c.ordem, c.nome), '[]') from public.categorias c where not c.arquivada),
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'tipo', p.tipo) order by p.nome), '[]')
                  from public.pessoas p where not p.arquivada),
    'contas', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'tipo', c.tipo, 'titularId', c.titular_id) order by c.criado_em), '[]')
                 from public.contas c where not c.arquivada),
    'regras', (select coalesce(jsonb_agg(jsonb_build_object('padrao', r.padrao, 'categoria', c.nome)), '[]')
                 from public.regras_categorizacao r join public.categorias c on c.id = r.categoria_id),
    'recentes', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from (
                   select t.descricao, t.tipo, t.valor_centavos, t.categoria_id from public.transacoes t
                   where t.status <> 'cancelado' order by t.criado_em desc limit 500) u),
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('id', m.usuario_id, 'nome', u.nome, 'papel', m.papel, 'cargo', m.cargo)), '[]')
                 from public.membros m left join public.usuarios u on u.id = m.usuario_id
                 where m.empresa_id = (select public.empresa_atual())),
    'empresas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'papel', m.papel)), '[]')
                   from public.membros m join public.empresas e on e.id = m.empresa_id where m.usuario_id = (select auth.uid())),
    'centros', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'codigo', c.codigo, 'arquivado', c.arquivado) order by c.nome), '[]')
                  from public.centros_custo c),
    'empreendimentos', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'codigo', e.codigo, 'arquivado', e.arquivado)
                          order by e.nome), '[]') from public.empreendimentos e),
    'titulares', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'tipo', t.tipo, 'arquivado', t.arquivado) order by t.nome), '[]')
                    from public.titulares t),
    'pix', (select jsonb_build_object('chave', x.chave, 'nome', x.nome, 'cidade', x.cidade) from public.pix_recebedor x where x.usuario_id = (select auth.uid())),
    'contagens', (select jsonb_build_object(
                    'revisao', count(*) filter (where t.status in ('pendente', 'em_revisao')),
                    'meus', count(*) filter (where t.status in ('pendente', 'em_revisao', 'aprovado') and t.responsavel_id = (select auth.uid())),
                    'espera', count(*) filter (where t.data is null and t.status <> 'cancelado'),
                    'vencidos', count(*) filter (where t.status in ('pendente', 'em_revisao', 'aprovado') and t.vencimento < p_hoje))
                  from public.transacoes t where t.status in ('pendente', 'em_revisao', 'aprovado') or t.data is null)
  );
$$;
revoke execute on function public.dados_do_site(date) from public, anon;
grant execute on function public.dados_do_site(date) to authenticated;

-- ============================================================== 4) códigos de recuperação das duas etapas
-- Quem perde o celular ficava sem entrar para sempre. São 8 códigos, guardados só como resumo (hash); cada geração troca os anteriores.
create table privado.codigos_recuperacao (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  codigos text[] not null,
  erros integer not null default 0,
  ultimo_erro timestamptz,
  criado_em timestamptz not null default now()
);
revoke all on privado.codigos_recuperacao from public, anon, authenticated;

create function privado.resumo_do_codigo(p_usuario uuid, p_codigo text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_usuario::text || '|' || lower(regexp_replace(coalesce(p_codigo, ''), '[^0-9a-fA-F]', '', 'g')), 'UTF8')), 'hex')
$$;
revoke execute on function privado.resumo_do_codigo(uuid, text) from public;

/** Gera 8 códigos novos e devolve uma única vez. Só com o código do app já confirmado nesta sessão. */
create function public.gerar_codigos_recuperacao()
returns text[] language plpgsql security definer set search_path = '' as $$
declare v text[];
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o código de verificação.' using errcode = '42501';
  end if;
  -- Os 12 primeiros algarismos de um uuid v4 são sorteados (48 bits).
  select array_agg(substr(x, 1, 4) || '-' || substr(x, 5, 4) || '-' || substr(x, 9, 4)) into v
  from (select replace(gen_random_uuid()::text, '-', '') as x from generate_series(1, 8)) s;
  insert into privado.codigos_recuperacao as c (usuario_id, codigos)
  values (auth.uid(), (select array_agg(privado.resumo_do_codigo(auth.uid(), k)) from unnest(v) k))
  on conflict (usuario_id) do update set codigos = excluded.codigos, erros = 0, ultimo_erro = null, criado_em = now();
  return v;
end $$;

/** A pessoa tem códigos guardados? */
create function public.tem_codigos_recuperacao()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.codigos_recuperacao c where c.usuario_id = auth.uid())
$$;

/**
 * Entrar sem o celular: confere o código e desliga as duas etapas, para a pessoa ativar de novo no aparelho novo.
 * Devolve 'ok', 'errado' ou 'espere' (8 erros seguidos travam por 1 hora). Não usa exceção: ela desfaria a contagem.
 */
create function public.usar_codigo_recuperacao(p_codigo text)
returns text language plpgsql security definer set search_path = '' as $$
declare c privado.codigos_recuperacao;
begin
  if auth.uid() is null then raise exception 'não autenticado' using errcode = '42501'; end if;
  select * into c from privado.codigos_recuperacao where usuario_id = auth.uid() for update;
  if not found then return 'errado'; end if;
  if c.erros >= 8 then
    if c.ultimo_erro > now() - interval '1 hour' then return 'espere'; end if;
    c.erros := 0;
  end if;
  if privado.resumo_do_codigo(auth.uid(), p_codigo) = any (c.codigos) then
    delete from auth.mfa_factors where user_id = auth.uid();
    delete from privado.codigos_recuperacao where usuario_id = auth.uid();
    return 'ok';
  end if;
  update privado.codigos_recuperacao set erros = c.erros + 1, ultimo_erro = now() where usuario_id = auth.uid();
  return 'errado';
end $$;
revoke execute on function public.gerar_codigos_recuperacao(), public.tem_codigos_recuperacao(), public.usar_codigo_recuperacao(text) from public, anon;
grant execute on function public.gerar_codigos_recuperacao(), public.tem_codigos_recuperacao(), public.usar_codigo_recuperacao(text) to authenticated;

-- ============================================================== 5) o banco responde?
/** Usada por /api/saude. Não diz nada além de sim. */
create function public.no_ar()
returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke execute on function public.no_ar() from public;
grant execute on function public.no_ar() to anon, authenticated;
