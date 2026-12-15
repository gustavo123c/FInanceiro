-- Criar conta pelo site (usuário + senha). A API pública continua fechada: só o servidor do site,
-- com o segredo, cria contas (com limite por aparelho e as regras de usuário e senha).

create or replace function privado.bloquear_cadastro_publico()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data ? 'empresa_id', false) then
    return new;
  end if;
  -- Conta criada pela tela "Criar conta" do site (public.criar_conta)
  if current_setting('saldo.cadastro_pelo_site', true) = 'sim' then
    return new;
  end if;
  if exists (select 1 from privado.config where chave = 'cadastro_aberto' and valor = 'sim') then
    return new;
  end if;
  raise exception 'Cadastro fechado: peça um convite ao administrador.' using errcode = '42501';
end $$;

/** Cria a conta já confirmada (o domínio do login por usuário não recebe e-mail). Devolve o id. */
create function public.criar_conta(p_segredo text, p_usuario text, p_senha text, p_nome text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  novo uuid := gen_random_uuid();
  usuario text := lower(trim(coalesce(p_usuario, '')));
  v_email text;
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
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

  if nullif(trim(coalesce(p_nome, '')), '') is not null then
    update public.usuarios set nome = left(trim(p_nome), 60) where id = novo;
  end if;
  return novo;
end $$;

revoke execute on function public.criar_conta(text, text, text, text) from public, authenticated;
grant execute on function public.criar_conta(text, text, text, text) to anon;
