-- Adicionar alguém à equipe direto pelo banco, com a sessão do administrador.
-- Antes o site usava a API de administração do Auth, que só grava os metadados depois de criar o usuário:
-- o gatilho "cadastro fechado" recusava sempre. Com esta função também não é preciso ter a chave de serviço no servidor.

create function public.criar_membro(p_usuario text, p_senha text, p_nome text, p_papel public.papel_membro, p_cargo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  novo uuid := gen_random_uuid();
  v_empresa uuid := public.empresa_atual();
  v_usuario text := lower(trim(coalesce(p_usuario, '')));
  v_email text := v_usuario || '@meusgastos.local';
  v_limite int;
begin
  if v_empresa is null or not public.eh_admin() or not public.mfa_ok() then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  if v_usuario !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'usuario_invalido' using errcode = '22023';
  end if;
  if length(coalesce(p_senha, '')) < 10 or length(p_senha) > 72 then
    raise exception 'senha_invalida' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then
    raise exception 'nome_invalido' using errcode = '22023';
  end if;
  -- Trava a empresa: dois convites ao mesmo tempo não passam do limite do plano.
  select p.limite_membros into v_limite
  from public.empresas e join public.planos p on p.id = e.plano_id
  where e.id = v_empresa for update of e;
  if v_limite is not null and (select count(*) from public.membros m where m.empresa_id = v_empresa) >= v_limite then
    raise exception 'limite_do_plano' using errcode = '54000';
  end if;
  if exists (select 1 from auth.users u where u.email = v_email) then
    raise exception 'usuario_existe' using errcode = '23505';
  end if;

  -- O gatilho criar_padroes_do_usuario lê empresa, papel e cargo daqui e cria o vínculo.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', novo, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), now(),
    jsonb_build_object(
      'provider', 'email', 'providers', jsonb_build_array('email'),
      'empresa_id', v_empresa, 'papel', p_papel, 'cargo', left(trim(coalesce(p_cargo, '')), 60)
    ),
    jsonb_build_object('nome', left(trim(p_nome), 60)),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(), novo, novo::text,
    jsonb_build_object('sub', novo::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );
  return novo;
end $$;

revoke execute on function public.criar_membro(text, text, text, public.papel_membro, text) from public, anon;
grant execute on function public.criar_membro(text, text, text, public.papel_membro, text) to authenticated;
