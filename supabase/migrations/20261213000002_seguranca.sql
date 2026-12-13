-- Segurança: cadastro público fechado e limite de tentativas de login.

-- 1) Ninguém cria conta sozinho pela API pública (a chave do Supabase fica no navegador, então qualquer
--    um poderia chamar /auth/v1/signup). Contas novas só entram:
--    - por convite de um admin (Ajustes → Equipe), que grava empresa_id no app_metadata (só a chave secreta consegue);
--    - ou com o cadastro aberto de propósito: insert into privado.config values ('cadastro_aberto', 'sim').
create function privado.bloquear_cadastro_publico()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data ? 'empresa_id', false) then
    return new;
  end if;
  if exists (select 1 from privado.config where chave = 'cadastro_aberto' and valor = 'sim') then
    return new;
  end if;
  raise exception 'Cadastro fechado: peça um convite ao administrador.' using errcode = '42501';
end $$;

revoke execute on function privado.bloquear_cadastro_publico() from public, anon, authenticated;

create trigger bloquear_cadastro_publico
  before insert on auth.users
  for each row execute function privado.bloquear_cadastro_publico();

-- 2) Tentativas de login erradas por aparelho (hash do IP; o IP em si não é guardado).
--    8 erros em 15 minutos → espera 15 minutos a partir do último erro.
create table privado.tentativas_login (
  chave text not null,
  em timestamptz not null default now()
);
create index tentativas_login_chave_em on privado.tentativas_login (chave, em);

/** Segundos que faltam para poder tentar de novo (0 = pode tentar). Só o servidor, com o segredo. */
create function public.login_espera(p_segredo text, p_chave text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
  ultima timestamptz;
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  delete from privado.tentativas_login where em < now() - interval '1 hour';
  select count(*), max(em) into n, ultima
  from privado.tentativas_login
  where chave = p_chave and em > now() - interval '15 minutes';
  if n < 8 then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from (ultima + interval '15 minutes' - now())))::integer);
end $$;

/** Anota o resultado: erro soma uma tentativa; acerto zera o contador daquele aparelho. */
create function public.login_resultado(p_segredo text, p_chave text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  if p_ok then
    delete from privado.tentativas_login where chave = p_chave;
  else
    insert into privado.tentativas_login (chave) values (left(p_chave, 128));
  end if;
end $$;

revoke execute on function public.login_espera(text, text) from public, authenticated;
revoke execute on function public.login_resultado(text, text, boolean) from public, authenticated;
grant execute on function public.login_espera(text, text) to anon;
grant execute on function public.login_resultado(text, text, boolean) to anon;

-- 3) As funções do aviso diário são chamadas só pelo servidor (sem login): quem está logado não precisa delas.
revoke execute on function public.dados_avisos(text) from authenticated;
revoke execute on function public.registrar_avisos(text, uuid, text[]) from authenticated;
revoke execute on function public.remover_inscricao_push(text, text) from authenticated;
