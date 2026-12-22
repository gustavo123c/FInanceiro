-- Correções da auditoria das 14 falhas: login, cadastro, equipe, limites de uso e de valor, notificações.

-- ============================================================== 1) tentativas de login
-- Conta a tentativa ANTES de conferir a senha, com trava por chave: cem pedidos ao mesmo tempo não passam do limite.
-- Recebe uma chave por aparelho e outra por conta, então trocar de endereço não dá tentativas novas contra a mesma conta.
-- login_espera e login_resultado continuam existindo para a versão do site que ainda estiver no ar durante a publicação.
create function public.login_tentar(p_segredo text, p_chaves text[], p_limites int[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  c record;
  n integer;
  ultima timestamptz;
  espera integer := 0;
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  -- Sempre na mesma ordem, para dois pedidos não travarem um ao outro.
  for c in select u.chave from unnest(p_chaves) as u(chave) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(c.chave, 0));
  end loop;
  delete from privado.tentativas_login where em < now() - interval '1 hour';
  for c in select u.chave, u.limite from unnest(p_chaves, p_limites) as u(chave, limite) loop
    select count(*), max(t.em) into n, ultima
    from privado.tentativas_login t
    where t.chave = c.chave and t.em > now() - interval '15 minutes';
    if n >= c.limite then
      espera := greatest(espera, 1, ceil(extract(epoch from (ultima + interval '15 minutes' - now())))::integer);
    end if;
  end loop;
  if espera = 0 then
    insert into privado.tentativas_login (chave) select left(u.chave, 128) from unnest(p_chaves) as u(chave);
  end if;
  return espera;
end $$;

/** Acertou: zera a conta e devolve só esta tentativa do aparelho (entrar na própria conta não libera novos palpites nas outras). */
create function public.login_acertou(p_segredo text, p_aparelho text, p_conta text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not privado.segredo_ok(p_segredo) then
    raise exception 'não autorizado';
  end if;
  delete from privado.tentativas_login where chave = p_conta;
  delete from privado.tentativas_login where ctid = (
    select t.ctid from privado.tentativas_login t where t.chave = p_aparelho order by t.em desc limit 1);
end $$;

revoke execute on function public.login_tentar(text, text[], int[]) from public, authenticated;
revoke execute on function public.login_acertou(text, text, text) from public, authenticated;
grant execute on function public.login_tentar(text, text[], int[]) to anon;
grant execute on function public.login_acertou(text, text, text) to anon;

-- ============================================================== 2) senhas e cadastro
/** A mesma regra do site (src/lib/senha.ts), para valer também em quem chama o banco direto. */
create function privado.senha_obvia(p_senha text, p_usuario text)
returns boolean language sql immutable set search_path = '' as $$
  select p_senha ~* '^(12345678|123456789|1234567890|password|senha123|senha1234|qwerty|abcdefgh|11111111|00000000)'
    or p_senha ~ '^(.)\1+$'
    or (length(p_usuario) >= 3 and position(lower(p_usuario) in lower(p_senha)) > 0)
$$;

alter table privado.cadastros_sem_segredo add column criou boolean not null default true;

/**
 * Cria a conta já confirmada (o domínio do login por usuário não recebe e-mail). Devolve o id.
 * Sem o segredo do servidor, usuário repetido devolve null em vez de erro: um erro desfaria a contagem da tentativa,
 * e daria para perguntar sem limite quais usuários existem.
 */
create or replace function public.criar_conta(p_segredo text, p_usuario text, p_senha text, p_nome text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  novo uuid := gen_random_uuid();
  usuario text := lower(trim(coalesce(p_usuario, '')));
  v_email text;
  v_cabecalhos json := nullif(current_setting('request.headers', true), '')::json;
  v_chave text;
begin
  -- Sem o segredo, o próprio banco limita por hora: 10 contas e 30 tentativas por endereço de internet, 40 contas no total.
  if not privado.segredo_ok(p_segredo) then
    v_chave := encode(sha256(convert_to('cadastro|' || coalesce(
      nullif(trim(split_part(coalesce(v_cabecalhos ->> 'cf-connecting-ip', v_cabecalhos ->> 'x-forwarded-for', ''), ',', 1)), ''),
      'desconhecido'), 'UTF8')), 'hex');
    perform pg_advisory_xact_lock(hashtextextended('cadastro_sem_segredo', 0));
    delete from privado.cadastros_sem_segredo where em < now() - interval '1 day';
    if exists (
      select 1 from privado.cadastros_sem_segredo c
      where c.em > now() - interval '1 hour'
      having count(*) filter (where c.chave = v_chave) >= 30
        or count(*) filter (where c.chave = v_chave and c.criou) >= 10
        or count(*) filter (where c.criou) >= 40
    ) then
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
  if privado.senha_obvia(p_senha, usuario) then
    raise exception 'senha_fraca' using errcode = '22023';
  end if;
  v_email := usuario || '@meusgastos.local';
  if exists (select 1 from auth.users u where u.email = v_email) then
    if v_chave is not null then
      insert into privado.cadastros_sem_segredo (chave, criou) values (v_chave, false);
      return null;
    end if;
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

-- Adicionar pessoa à equipe: a senha inicial segue a mesma regra. O resto da função não muda.
do $$
declare
  def text := pg_get_functiondef('public.criar_membro(text, text, text, public.papel_membro, text)'::regprocedure);
  ancora text := 'if length(trim(coalesce(p_nome, ''''))) < 2 then';
begin
  if position(ancora in def) = 0 then raise exception 'criar_membro mudou: confira esta migração'; end if;
  execute replace(def, ancora, 'if privado.senha_obvia(p_senha, v_usuario) then
    raise exception ''senha_fraca'' using errcode = ''22023'';
  end if;
  ' || ancora);
end $$;

-- ============================================================== 3) equipe
-- O administrador muda papel e cargo, e só. Antes dava para trocar QUEM era o membro pelo id de alguém de fora.
revoke update on public.membros from authenticated;
grant update (papel, cargo) on public.membros to authenticated;

-- ============================================================== 4) limites de uso
/** Cria uma empresa nova com as categorias padrão e o usuário como admin. No máximo 5 por administrador. */
create or replace function public.criar_empresa(nome_empresa text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare nova uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if not public.mfa_ok() then
    raise exception 'Confirme o código de verificação.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('criar_empresa|' || auth.uid()::text, 0));
  if (select count(*) from public.membros m where m.usuario_id = auth.uid() and m.papel = 'admin') >= 5 then
    raise exception 'Você já administra 5 empresas, que é o máximo.' using errcode = 'P0001';
  end if;
  insert into public.empresas (nome) values (trim(nome_empresa)) returning id into nova;
  insert into public.membros (empresa_id, usuario_id, papel) values (nova, auth.uid(), 'admin');
  perform public.criar_padroes_da_empresa(nova, auth.uid());
  update public.usuarios set empresa_atual_id = nova where id = auth.uid();
  return nova;
end;
$$;

-- Lançamentos por mês do plano. Um contador (e não count(*)) para valer também com pedidos ao mesmo tempo:
-- a linha da empresa fica travada até o fim da gravação. Conta o que foi criado no mês; cancelar não devolve.
create table privado.uso_lancamentos (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  mes date not null,
  quantidade integer not null,
  primary key (empresa_id, mes)
);
revoke all on privado.uso_lancamentos from public, anon, authenticated;

insert into privado.uso_lancamentos (empresa_id, mes, quantidade)
select t.empresa_id, date_trunc('month', now() at time zone 'America/Sao_Paulo')::date, count(*)
from public.transacoes t
where date_trunc('month', t.criado_em at time zone 'America/Sao_Paulo') = date_trunc('month', now() at time zone 'America/Sao_Paulo')
group by t.empresa_id;

create function public.limitar_lancamentos_do_mes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_mes date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  r record;
  v_total integer;
  v_limite integer;
begin
  for r in select n.empresa_id, count(*)::int as qtd from novos n group by n.empresa_id order by n.empresa_id loop
    insert into privado.uso_lancamentos as u (empresa_id, mes, quantidade) values (r.empresa_id, v_mes, r.qtd)
    on conflict (empresa_id, mes) do update set quantidade = u.quantidade + excluded.quantidade
    returning u.quantidade into v_total;
    select p.limite_lancamentos_mes into v_limite
    from public.empresas e join public.planos p on p.id = e.plano_id where e.id = r.empresa_id;
    if v_total > v_limite then
      raise exception 'O plano da empresa permite % lançamentos novos por mês. Restam % neste mês.', v_limite, greatest(0, v_limite - (v_total - r.qtd))
        using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;
revoke execute on function public.limitar_lancamentos_do_mes() from public, anon, authenticated;
create trigger limitar_lancamentos_do_mes after insert on public.transacoes
  referencing new table as novos for each statement execute function public.limitar_lancamentos_do_mes();

-- Perguntas e leituras com IA: 40 por pessoa e 500 no site inteiro por dia. Cada uso custa dinheiro na conta do dono do site.
create table privado.uso_ia (
  dia date not null,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  quantidade integer not null,
  primary key (dia, usuario_id)
);
revoke all on privado.uso_ia from public, anon, authenticated;

/** Reserva um uso de hoje; false quando o limite acabou. */
create function public.usar_ia()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'não autorizado' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('uso_ia', 0));
  delete from privado.uso_ia where dia < hoje - 30;
  if (select coalesce(sum(u.quantidade), 0) >= 500 or coalesce(sum(u.quantidade) filter (where u.usuario_id = auth.uid()), 0) >= 40
      from privado.uso_ia u where u.dia = hoje) then
    return false;
  end if;
  insert into privado.uso_ia as u (dia, usuario_id, quantidade) values (hoje, auth.uid(), 1)
  on conflict (dia, usuario_id) do update set quantidade = u.quantidade + 1;
  return true;
end $$;
revoke execute on function public.usar_ia() from public, anon;
grant execute on function public.usar_ia() to authenticated;

-- ============================================================== 5) teto de valores
-- O mesmo do site (R$ 100 milhões por lançamento). Saldos de conta podem ser maiores: até R$ 10 bilhões.
alter table public.transacoes add constraint transacoes_valor_teto check (valor_centavos <= 10000000000);
alter table public.recorrencias add constraint recorrencias_valor_teto check (valor_centavos <= 10000000000);
alter table public.metas add constraint metas_valor_teto check (valor_centavos <= 10000000000);
alter table public.extrato_itens add constraint extrato_itens_valor_teto check (abs(valor_centavos) <= 10000000000);
alter table public.contas add constraint contas_saldo_teto check (abs(saldo_inicial_centavos) <= 1000000000000);
alter table public.extratos add constraint extratos_saldo_teto check (abs(saldo_centavos) <= 1000000000000);

-- ============================================================== 6) notificações
-- O servidor do site envia pedidos para este endereço: só os serviços de notificação dos navegadores são aceitos.
create or replace function public.registrar_inscricao_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.mfa_ok() then
    raise exception 'Confirme o código de verificação.' using errcode = '42501';
  end if;
  if auth.uid() is null then
    raise exception 'sem sessão';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/' then
    raise exception 'endereco_invalido' using errcode = '22023';
  end if;
  delete from public.inscricoes_push where endpoint = p_endpoint;
  insert into public.inscricoes_push (usuario_id, endpoint, p256dh, auth, aparelho)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_aparelho, 80));
end $$;
