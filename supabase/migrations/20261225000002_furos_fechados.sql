-- Correções da auditoria de 25/12: quem sai da equipe, exclusão de conta, backup, conciliação e lançamentos do extrato.
-- O site antigo continua funcionando com o banco novo.

-- ============================================================== 1) sair da equipe
-- A empresa aberta continuava gravada no perfil de quem foi removido: o celular seguia recebendo avisos com os valores dela,
-- e a pessoa ficava presa na tela de entrar. Agora ela passa para outra empresa sua ou ganha uma vazia, como quem acabou de chegar.
create function public.saiu_da_empresa()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_outra uuid;
begin
  if not exists (select 1 from public.usuarios u where u.id = old.usuario_id and u.empresa_atual_id = old.empresa_id) then return null; end if;
  select m.empresa_id into v_outra from public.membros m where m.usuario_id = old.usuario_id order by m.criado_em limit 1;
  if v_outra is null then
    insert into public.empresas (nome) values ('Minha empresa') returning id into v_outra;
    insert into public.membros (empresa_id, usuario_id, papel) values (v_outra, old.usuario_id, 'admin');
    perform public.criar_padroes_da_empresa(v_outra, old.usuario_id);
  end if;
  update public.usuarios set empresa_atual_id = v_outra where id = old.usuario_id;
  return null;
end $$;
revoke execute on function public.saiu_da_empresa() from public, anon, authenticated;
-- Só quando alguém é removido; na exclusão de uma empresa ou de uma conta (em cascata) não há o que arrumar.
create trigger saiu after delete on public.membros
  for each row when (pg_trigger_depth() = 0) execute function public.saiu_da_empresa();

-- Quem foi removido antes desta mudança.
do $$
declare r record; v_outra uuid;
begin
  for r in
    select u.id from public.usuarios u
    where not exists (select 1 from public.membros m where m.usuario_id = u.id and m.empresa_id = u.empresa_atual_id)
  loop
    select m.empresa_id into v_outra from public.membros m where m.usuario_id = r.id order by m.criado_em limit 1;
    if v_outra is null then
      insert into public.empresas (nome) values ('Minha empresa') returning id into v_outra;
      insert into public.membros (empresa_id, usuario_id, papel) values (v_outra, r.id, 'admin');
      perform public.criar_padroes_da_empresa(v_outra, r.id);
    end if;
    update public.usuarios set empresa_atual_id = v_outra where id = r.id;
  end loop;
end $$;

-- Segunda tranca: os avisos conferem se a pessoa ainda é da empresa.
do $$
declare
  def text := pg_get_functiondef('public.dados_avisos(text)'::regprocedure);
  ancora text := 'where u.empresa_atual_id is not null';
begin
  if position(ancora in def) = 0 then raise exception 'dados_avisos mudou: confira esta migração'; end if;
  execute replace(def, ancora, 'where exists (select 1 from public.membros m where m.usuario_id = u.id and m.empresa_id = u.empresa_atual_id)');
end $$;

-- Dois administradores se rebaixando ao mesmo tempo deixavam a empresa sem nenhum: um espera o outro.
create or replace function public.manter_um_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.papel = 'admin' and (tg_op = 'DELETE' or new.papel <> 'admin') then
    perform 1 from public.empresas where id = old.empresa_id for update;
    if found and not exists (select 1 from public.membros where empresa_id = old.empresa_id and papel = 'admin' and usuario_id <> old.usuario_id) then
      raise exception 'A empresa precisa de pelo menos um administrador.' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;

-- ============================================================== 2) excluir a conta apaga também o histórico
-- O histórico guardava uma cópia de cada linha apagada, para sempre, ao contrário do que o site promete.
-- Continua imutável para todo mundo; só esta exclusão, dentro da própria transação, passa.
create or replace function public.auditoria_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('saldo.excluindo_empresas', true) = 'sim' and current_user <> 'authenticated' then return old; end if;
  raise exception 'O histórico de alterações não pode ser mudado.' using errcode = '42501';
end $$;

create or replace function public.excluir_minha_conta()
returns void language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  v_empresas uuid[];
begin
  if eu is null then raise exception 'não autenticado'; end if;
  if not public.mfa_ok() then
    raise exception 'Confirme o código de verificação.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.membros m
    where m.usuario_id = eu and m.papel = 'admin'
      and exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu)
      and not exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu and o.papel = 'admin')
  ) then
    raise exception 'Você é o único administrador de uma empresa com outros membros. Passe a administração para alguém antes.'
      using errcode = 'P0001';
  end if;
  select coalesce(array_agg(m.empresa_id), '{}') into v_empresas from public.membros m
  where m.usuario_id = eu and not exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu);
  delete from public.empresas e where e.id = any (v_empresas);
  delete from auth.users where id = eu;
  perform set_config('saldo.excluindo_empresas', 'sim', true);
  delete from public.auditoria where empresa_id = any (v_empresas);
  perform set_config('saldo.excluindo_empresas', '', true);
end $$;

-- ============================================================== 3) backup e avisos
-- A API usa este limite na chamada inteira: o padrão, de poucos segundos, não basta quando o histórico cresce.
alter function public.backup_semanal(text) set statement_timeout = '50s';

/** Existe uma cópia de menos de 9 dias? Usada pela vigia, que avisa por e-mail quando a cópia semanal para. */
create function public.backup_em_dia()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.backups where feito_em > now() - interval '9 days')
$$;
revoke execute on function public.backup_em_dia() from public;
grant execute on function public.backup_em_dia() to anon, authenticated;

/** O aviso não chegou a nenhum aparelho: volta a poder ser enviado. */
create function public.esquecer_avisos(p_segredo text, p_usuario uuid, p_chaves text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not privado.segredo_ok(p_segredo) then raise exception 'não autorizado'; end if;
  delete from privado.avisos_enviados where usuario_id = p_usuario and chave = any (p_chaves);
end $$;
revoke execute on function public.esquecer_avisos(text, uuid, text[]) from public, authenticated;
grant execute on function public.esquecer_avisos(text, uuid, text[]) to anon;

-- ============================================================== 4) lançamentos e extrato
-- A chave que reconhece repetidos começa pela data. Pagar, receber ou conciliar mudava a data e não a chave,
-- e importar a mesma conta depois não acusava a repetição.
create function public.chave_segue_a_data()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.chave_dedup = old.chave_dedup and position('|' in new.chave_dedup) > 0 then
    new.chave_dedup := coalesce(to_char(new.data, 'YYYY-MM-DD'), 'sem-data') || substr(new.chave_dedup, position('|' in new.chave_dedup));
  end if;
  return new;
end $$;
revoke execute on function public.chave_segue_a_data() from public, anon, authenticated;
create trigger chave_segue_a_data before update of data on public.transacoes
  for each row when (old.data is distinct from new.data) execute function public.chave_segue_a_data();

update public.transacoes
set chave_dedup = coalesce(to_char(data, 'YYYY-MM-DD'), 'sem-data') || substr(chave_dedup, position('|' in chave_dedup))
where chave_dedup ~ '^(sem-data|\d{4}-\d{2}-\d{2})\|'
  and split_part(chave_dedup, '|', 1) <> coalesce(to_char(data, 'YYYY-MM-DD'), 'sem-data');

-- Mudou o valor, o tipo ou a conta de um lançamento conciliado: se não bate mais com o banco, o item volta para as pendências.
create function public.transacao_nao_bate_mais()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_itens uuid[];
begin
  select array_agg(i.id) into v_itens from public.extrato_itens i
  where i.empresa_id = new.empresa_id and i.transacao_id = new.id
    and public.efeito_na_conta(new.tipo, new.valor_centavos, new.conta_id, new.conta_destino_id, i.conta_id) is distinct from i.valor_centavos;
  if v_itens is null then return null; end if;
  -- Quem editou decidiu a situação e a data: soltar o item não volta para as de antes.
  update public.extrato_itens set antes_status = null, antes_data = null, antes_conferido = false where id = any (v_itens);
  update public.extrato_itens set transacao_id = null where id = any (v_itens);
  return null;
end $$;
revoke execute on function public.transacao_nao_bate_mais() from public, anon, authenticated;
create trigger nao_bate_mais after update of valor_centavos, tipo, conta_id, conta_destino_id on public.transacoes
  for each row when ((old.valor_centavos, old.tipo, old.conta_id, old.conta_destino_id) is distinct from
                     (new.valor_centavos, new.tipo, new.conta_id, new.conta_destino_id))
  execute function public.transacao_nao_bate_mais();

-- Item de um extrato cancelado não liga mais (uma aba antiga ainda o mostrava).
do $$
declare
  def text := pg_get_functiondef('public.conciliar(jsonb)'::regprocedure);
  ancora text := 'and i.transacao_id is null and t.status <> ''cancelado''';
begin
  if position(ancora in def) = 0 then raise exception 'conciliar mudou: confira esta migração'; end if;
  execute replace(def, ancora, 'and i.transacao_id is null and not i.cancelado and t.status <> ''cancelado''');
end $$;

/** Cria os lançamentos que faltavam e já os liga ao extrato: tudo ou nada. Roda com as permissões de quem chama. */
create function public.lancar_do_extrato(p_linhas jsonb, p_pares jsonb)
returns integer language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 1000 then
    raise exception 'Nada para lançar.' using errcode = 'P0001';
  end if;
  insert into public.transacoes (id, tipo, valor_centavos, data, descricao, descricao_normalizada, conta_id, conta_destino_id,
    categoria_id, eh_pagamento_fatura, origem, chave_dedup)
  select l.id, l.tipo, l.valor_centavos, l.data, l.descricao, l.descricao_normalizada, l.conta_id, l.conta_destino_id,
    l.categoria_id, l.eh_pagamento_fatura, 'extrato', l.chave_dedup
  from jsonb_populate_recordset(null::public.transacoes, p_linhas) l;
  return public.conciliar(p_pares);
end $$;
revoke execute on function public.lancar_do_extrato(jsonb, jsonb) from public, anon;
grant execute on function public.lancar_do_extrato(jsonb, jsonb) to authenticated;

-- ============================================================== 5) menos idas ao banco
/** Quantos lançamentos usam cada conta e cada pessoa (Ajustes fazia uma consulta por cadastro). */
create function public.usos_dos_cadastros()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'contas', (select coalesce(jsonb_object_agg(x.id, x.n), '{}') from (
      select t.conta_id as id, count(*) as n from public.transacoes t where t.conta_id is not null group by 1) x),
    'pessoas', (select coalesce(jsonb_object_agg(x.id, x.n), '{}') from (
      select t.pessoa_id as id, count(*) as n from public.transacoes t where t.pessoa_id is not null group by 1) x))
$$;
revoke execute on function public.usos_dos_cadastros() from public, anon;
grant execute on function public.usos_dos_cadastros() to authenticated;

create index auditoria_tabela on public.auditoria (empresa_id, tabela, criado_em desc);
