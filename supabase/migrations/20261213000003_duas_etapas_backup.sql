-- Verificação em duas etapas (opcional), alerta de novo acesso e backup semanal.

-- 1) Duas etapas: quem ativou só lê/escreve dados depois de digitar o código (sessão "aal2").
--    Vale também para quem tentar usar a API direto com usuário e senha.
create function public.mfa_ok()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
end $$;

revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format(
      'create policy exige_duas_etapas on public.%I as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok())',
      t
    );
  end loop;
end $$;

-- As funções que mudam dados por fora do RLS também pedem o código (ex.: excluir a conta).
do $$
declare
  f regprocedure;
  def text;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public'
      and p.proname in ('criar_empresa', 'excluir_minha_conta', 'registrar_inscricao_push', 'trocar_empresa')
  loop
    def := pg_get_functiondef(f);
    def := regexp_replace(
      def,
      '\mbegin\M',
      'begin
  if not public.mfa_ok() then
    raise exception ''Confirme o código de verificação.'' using errcode = ''42501'';
  end if;',
      'i'
    );
    execute def;
  end loop;
end $$;

-- 2) Alerta de novo acesso: o servidor (com o segredo) pega os aparelhos com notificação daquela pessoa.
create function public.inscricoes_do_usuario(p_segredo text, p_usuario uuid)
returns table (endpoint text, p256dh text, auth text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  return query select i.endpoint, i.p256dh, i.auth from public.inscricoes_push i where i.usuario_id = p_usuario;
end $$;

revoke execute on function public.inscricoes_do_usuario(text, uuid) from public, authenticated;
grant execute on function public.inscricoes_do_usuario(text, uuid) to anon;

-- 3) Backup semanal: uma foto de todas as tabelas, guardada fora do alcance da API.
--    Fica com as 8 últimas (2 meses). Restaurar: só por SQL, com cuidado.
create table privado.backups (
  id bigint generated always as identity primary key,
  feito_em timestamptz not null default now(),
  dados jsonb not null
);

/** Chamado todo dia pelo cron; só faz a foto se a última tiver 6 dias ou mais. Devolve true quando fez. */
create function public.backup_semanal(p_segredo text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  t text;
  linhas jsonb;
  tudo jsonb := '{}'::jsonb;
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  if exists (select 1 from privado.backups where feito_em > now() - interval '6 days') then
    return false;
  end if;
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into linhas;
    tudo := tudo || jsonb_build_object(t, linhas);
  end loop;
  insert into privado.backups (dados) values (tudo);
  delete from privado.backups where id not in (select id from privado.backups order by feito_em desc limit 8);
  return true;
end $$;

revoke execute on function public.backup_semanal(text) from public, authenticated;
grant execute on function public.backup_semanal(text) to anon;
