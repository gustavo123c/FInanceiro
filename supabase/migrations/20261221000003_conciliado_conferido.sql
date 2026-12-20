-- Conciliar com o extrato é conferir: o lançamento ligado a um item do banco fica marcado como conferido.
-- Separar (o "Desfazer" da conciliação) devolve a marcação que ele tinha antes, como já fazia com a situação.

alter table public.extrato_itens add column antes_conferido boolean;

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
    update public.transacoes set conferido = true where empresa_id = new.empresa_id and id = new.transacao_id and not conferido;
  elsif new.transacao_id is null then
    new.antes_status := null;
    new.antes_data := null;
    new.antes_conferido := null;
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
  -- Só volta a situação se ninguém mexeu depois.
  if old.antes_status is not null then
    update public.transacoes t set status = old.antes_status, data = old.antes_data
    where t.empresa_id = old.empresa_id and t.id = old.transacao_id and t.status = 'pago' and t.data = old.data;
  end if;
  return null;
end $$;

drop trigger separado on public.extrato_itens;
create trigger separado after update of transacao_id on public.extrato_itens
  for each row when (old.transacao_id is not null and new.transacao_id is null)
  execute function public.item_separado();

-- O que já estava conciliado antes desta mudança também conta como conferido.
update public.transacoes t set conferido = true
where not t.conferido and exists (select 1 from public.extrato_itens i where i.empresa_id = t.empresa_id and i.transacao_id = t.id);
