-- Criar conta também quando o servidor não tem o CRON_SECRET (ex.: Render).
-- Sem o segredo, vale um limite guardado no banco (só o hash do endereço, nunca o IP).

create table privado.cadastros_sem_segredo (
  chave text not null,
  em timestamptz not null default now()
);
create index on privado.cadastros_sem_segredo (em);
revoke all on privado.cadastros_sem_segredo from public, anon, authenticated;

/** Cria a conta já confirmada (o domínio do login por usuário não recebe e-mail). Devolve o id. */
create or replace function public.criar_conta(p_segredo text, p_usuario text, p_senha text, p_nome text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  novo uuid := gen_random_uuid();
  usuario text := lower(trim(coalesce(p_usuario, '')));
  v_email text;
  v_cabecalhos json := nullif(current_setting('request.headers', true), '')::json;
  v_chave text;
begin
  -- Sem o segredo do servidor (ex.: hospedagem sem CRON_SECRET), o próprio banco limita:
  -- 10 contas por hora por endereço de internet e 40 por hora no total.
  if not privado.segredo_ok(p_segredo) then
    v_chave := encode(sha256(convert_to('cadastro|' || coalesce(
      nullif(trim(split_part(coalesce(v_cabecalhos ->> 'cf-connecting-ip', v_cabecalhos ->> 'x-forwarded-for', ''), ',', 1)), ''),
      'desconhecido'), 'UTF8')), 'hex');
    delete from privado.cadastros_sem_segredo where em < now() - interval '1 day';
    if (select count(*) from privado.cadastros_sem_segredo c where c.chave = v_chave and c.em > now() - interval '1 hour') >= 10
       or (select count(*) from privado.cadastros_sem_segredo c where c.em > now() - interval '1 hour') >= 40 then
      raise exception 'muitos_cadastros' using errcode = '54000';
    end if;
  end if;
  if usuario !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'usuario_invalido' using errcode = '22023';
  end if;
  if usuario in ('admin', 'administrador', 'root', 'suporte', 'saldo', 'sistema', 'teste') then
    raise exception 'usuario_reservado' using errcode = '22023';
  end if;
  if length(coalesce(p_senha, '')) < 8 or length(p_senha) > 72 then
    raise exception 'senha_invalida' using errcode = '22023';
  end if;
  v_email := usuario || '@meusgastos.local';
  if exists (select 1 from auth.users u where u.email = v_email) then
    raise exception 'usuario_existe' using errcode = '23505';
  end if;

  perform set_config('saldo.cadastro_pelo_site', 'sim', true);
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', novo, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('nome', nullif(trim(coalesce(p_nome, '')), '')),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(), novo, novo::text,
    jsonb_build_object('sub', novo::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );
  perform set_config('saldo.cadastro_pelo_site', '', true);
  if v_chave is not null then
    insert into privado.cadastros_sem_segredo (chave) values (v_chave);
  end if;

  if nullif(trim(coalesce(p_nome, '')), '') is not null then
    update public.usuarios set nome = left(trim(p_nome), 60) where id = novo;
  end if;
  return novo;
end $$;

revoke execute on function public.criar_conta(text, text, text, text) from public, authenticated;
grant execute on function public.criar_conta(text, text, text, text) to anon;
