-- Quem anota a compra do cartão à mão costuma deixá-la na conta corrente. Ao confirmar que é a mesma compra do extrato
-- do cartão, o lançamento passa para o cartão, em vez de entrar outro. Separar devolve a conta que ele tinha.
alter table public.extrato_itens add column antes_conta_id uuid;

create or replace function public.conciliar(p_pares jsonb)
returns integer language plpgsql set search_path = '' as $$
declare total integer; ligados integer; v_mudam jsonb;
begin
  if jsonb_typeof(p_pares) <> 'array' or jsonb_array_length(p_pares) not between 1 and 5000 then
    raise exception 'Nada para conferir.' using errcode = 'P0001';
  end if;
  total := jsonb_array_length(p_pares);

  -- Só gasto já pago, de uma conta que não é cartão e que nenhum banco confirmou.
  select jsonb_agg(jsonb_build_object('item', i.id, 'transacao', t.id, 'antes', t.conta_id, 'nova', i.conta_id)) into v_mudam
  from jsonb_to_recordset(p_pares) as p(item uuid, transacao uuid)
  join public.extrato_itens i on i.id = p.item
  join public.contas nova on nova.id = i.conta_id and nova.tipo = 'cartao'
  join public.transacoes t on t.id = p.transacao
  join public.contas antes on antes.id = t.conta_id and antes.tipo <> 'cartao'
  where i.transacao_id is null and not i.cancelado and t.tipo = 'saida' and t.status = 'pago' and t.valor_centavos = -i.valor_centavos
    and not exists (select 1 from public.extrato_itens o where o.transacao_id = t.id);
  if v_mudam is not null then
    update public.transacoes t set conta_id = m.nova
    from jsonb_to_recordset(v_mudam) as m(transacao uuid, nova uuid)
    where t.id = m.transacao;
  end if;

  -- item_ao_ligar guarda no item a conta de antes; o site não tem permissão para gravar essa coluna.
  perform set_config('saldo.contas_de_antes', coalesce(v_mudam::text, ''), true);
  update public.extrato_itens i set transacao_id = t.id, ignorado = false
  from jsonb_to_recordset(p_pares) as p(item uuid, transacao uuid)
  join public.transacoes t on t.id = p.transacao
  where i.id = p.item and i.transacao_id is null and not i.cancelado and t.status <> 'cancelado'
    and public.efeito_na_conta(t.tipo, t.valor_centavos, t.conta_id, t.conta_destino_id, i.conta_id) = i.valor_centavos;
  get diagnostics ligados = row_count;
  perform set_config('saldo.contas_de_antes', '', true);
  if ligados <> total then
    raise exception 'Algum lançamento mudou enquanto você conferia. Atualize a página e tente de novo.' using errcode = 'P0001';
  end if;

  update public.transacoes t set status = 'pago', data = i.data
  from jsonb_to_recordset(p_pares) as p(item uuid, transacao uuid)
  join public.extrato_itens i on i.id = p.item
  where t.id = p.transacao and (t.status <> 'pago' or t.data is null);
  return ligados;
end $$;

create or replace function public.item_ao_ligar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.transacao_id is not null and new.transacao_id is distinct from old.transacao_id then
    select status, data, conferido into t from public.transacoes where empresa_id = new.empresa_id and id = new.transacao_id;
    if t.status <> 'pago' or t.data is null then
      new.antes_status := t.status;
      new.antes_data := t.data;
    else
      new.antes_status := null;
      new.antes_data := null;
    end if;
    new.antes_conferido := t.conferido;
    new.antes_conta_id := (
      select m.antes
      from jsonb_to_recordset(nullif(current_setting('saldo.contas_de_antes', true), '')::jsonb) as m(item uuid, transacao uuid, antes uuid)
      where m.item = new.id and m.transacao = new.transacao_id
    );
    update public.transacoes set conferido = true where empresa_id = new.empresa_id and id = new.transacao_id and not conferido;
  elsif new.transacao_id is null then
    new.antes_status := null;
    new.antes_data := null;
    new.antes_conferido := null;
    new.antes_conta_id := null;
  end if;
  return new;
end $$;

create or replace function public.item_separado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- O outro lado de uma transferência continua ligado: o lançamento segue conferido e pago.
  if exists (select 1 from public.extrato_itens i where i.empresa_id = old.empresa_id and i.transacao_id = old.transacao_id) then
    return null;
  end if;
  if old.antes_conferido is not null then
    update public.transacoes set conferido = old.antes_conferido where empresa_id = old.empresa_id and id = old.transacao_id;
  end if;
  -- A conta e a situação só voltam se ninguém mexeu depois.
  if old.antes_conta_id is not null then
    update public.transacoes t set conta_id = old.antes_conta_id
    where t.empresa_id = old.empresa_id and t.id = old.transacao_id and t.conta_id = old.conta_id
      and exists (select 1 from public.contas c where c.empresa_id = old.empresa_id and c.id = old.antes_conta_id);
  end if;
  if old.antes_status is not null then
    update public.transacoes t set status = old.antes_status, data = old.antes_data
    where t.empresa_id = old.empresa_id and t.id = old.transacao_id and t.status = 'pago' and t.data = old.data;
  end if;
  return null;
end $$;
