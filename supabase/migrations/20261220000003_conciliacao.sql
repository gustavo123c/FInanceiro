-- Saldo por conta e conciliação com o extrato do banco (OFX).

-- Quanto a conta tinha no começo do dia "saldo_inicial_data". Sem data, o saldo soma tudo o que foi lançado.
alter table public.contas
  add column saldo_inicial_centavos bigint not null default 0,
  add column saldo_inicial_data date;

create table public.extratos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  conta_id uuid not null,
  nome_arquivo text not null check (length(nome_arquivo) between 1 and 200),
  -- Banco e só o final do número da conta, para avisar quando o arquivo é de outra conta.
  conta_banco text check (length(conta_banco) <= 40),
  inicio date not null,
  fim date not null,
  saldo_centavos bigint,
  saldo_data date,
  criado_em timestamptz not null default now(),
  constraint extratos_periodo check (inicio <= fim),
  constraint extratos_saldo check ((saldo_centavos is null) = (saldo_data is null)),
  constraint extratos_empresa_id_key unique (empresa_id, id),
  constraint extratos_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete cascade
);
create index extratos_conta on public.extratos (empresa_id, conta_id, fim desc);
create index extratos_usuario on public.extratos (usuario_id);

create table public.extrato_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  extrato_id uuid not null,
  conta_id uuid not null,
  data date not null,
  -- Com sinal: positivo entrou na conta, negativo saiu.
  valor_centavos bigint not null check (valor_centavos <> 0),
  descricao text not null check (length(descricao) between 1 and 200),
  -- data|valor|descrição|nº da repetição: enviar de novo um período já enviado não duplica nada.
  chave text not null,
  transacao_id uuid,
  ignorado boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint extrato_itens_chave unique (conta_id, chave),
  -- Um lançamento só fecha com um item por conta (uma transferência aparece no extrato das duas).
  constraint extrato_itens_transacao unique (conta_id, transacao_id),
  constraint extrato_itens_extrato_fk foreign key (empresa_id, extrato_id) references public.extratos (empresa_id, id) on delete cascade,
  constraint extrato_itens_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete cascade,
  -- Excluir o lançamento devolve o item para "falta lançar".
  constraint extrato_itens_transacao_fk foreign key (empresa_id, transacao_id)
    references public.transacoes (empresa_id, id) on delete set null (transacao_id)
);
create index extrato_itens_conta on public.extrato_itens (empresa_id, conta_id, data desc);
create index extrato_itens_extrato on public.extrato_itens (empresa_id, extrato_id);
create index extrato_itens_lancamento on public.extrato_itens (empresa_id, transacao_id);
-- A transferência conta no saldo das duas contas.
create index if not exists transacoes_conta_destino on public.transacoes (empresa_id, conta_destino_id) where conta_destino_id is not null;

do $$
declare t text;
begin
  foreach t in array array['extratos', 'extrato_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke update on public.%I from authenticated', t);
    execute format('create policy "ler da empresa atual" on public.%I for select to authenticated
                      using (empresa_id = (select public.empresa_atual()))', t);
    execute format('create policy "editar na empresa atual" on public.%I for all to authenticated
                      using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
                      with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))', t);
    execute format('create policy exige_duas_etapas on public.%I as restrictive for all to authenticated
                      using (public.mfa_ok()) with check (public.mfa_ok())', t);
  end loop;
end $$;
-- O que veio do banco não muda: só dá para ligar a um lançamento ou ignorar.
grant update (transacao_id, ignorado) on public.extrato_itens to authenticated;

create trigger auditar after insert or update or delete on public.extratos
  for each row execute function public.registrar_auditoria();

-- Quanto um lançamento muda o saldo de uma conta. A mesma regra está em efeitoNaConta (conciliacao.ts).
create function public.efeito_na_conta(p_tipo public.tipo_movimento, p_valor bigint, p_origem uuid, p_destino uuid, p_conta uuid)
returns bigint language sql immutable set search_path = '' as $$
  select case
    when p_tipo = 'transferencia' then
      (case when p_destino = p_conta then p_valor else 0 end) - (case when p_origem = p_conta then p_valor else 0 end)
    when p_origem is distinct from p_conta then 0
    when p_tipo = 'entrada' then p_valor
    else -p_valor
  end
$$;

-- Saldo de cada conta hoje e no dia do último saldo informado pelo banco. Só conta o que já foi pago, até p_hoje.
-- Roda com as permissões de quem chama: o RLS limita à empresa atual.
create function public.saldos_das_contas(p_hoje date)
returns table (
  conta_id uuid, saldo bigint, movimentos bigint,
  banco_saldo bigint, banco_data date, saldo_no_dia_do_banco bigint, a_conferir bigint
) language sql stable set search_path = '' as $$
  select c.id,
    c.saldo_inicial_centavos + coalesce(m.hoje, 0)::bigint,
    coalesce(m.n, 0),
    e.saldo_centavos,
    e.saldo_data,
    case when e.saldo_data is not null then c.saldo_inicial_centavos + coalesce(m.no_dia, 0)::bigint end,
    (select count(*) from public.extrato_itens i
      where i.empresa_id = c.empresa_id and i.conta_id = c.id and i.transacao_id is null and not i.ignorado)
  from public.contas c
  left join lateral (
    select x.saldo_centavos, x.saldo_data from public.extratos x
    where x.empresa_id = c.empresa_id and x.conta_id = c.id and x.saldo_data is not null
    order by x.saldo_data desc, x.criado_em desc limit 1
  ) e on true
  left join lateral (
    select count(*) filter (where t.data <= p_hoje) n,
      sum(public.efeito_na_conta(t.tipo, t.valor_centavos, t.conta_id, t.conta_destino_id, c.id)) filter (where t.data <= p_hoje) hoje,
      sum(public.efeito_na_conta(t.tipo, t.valor_centavos, t.conta_id, t.conta_destino_id, c.id)) filter (where t.data <= e.saldo_data) no_dia
    from public.transacoes t
    where t.empresa_id = c.empresa_id
      and (t.conta_id = c.id or (t.tipo = 'transferencia' and t.conta_destino_id = c.id))
      and t.status = 'pago' and t.data is not null
      and (c.saldo_inicial_data is null or t.data >= c.saldo_inicial_data)
  ) m on true
$$;

-- Liga itens do extrato a lançamentos: [{"item": uuid, "transacao": uuid}]. Só liga quando a conta e o valor batem,
-- tudo ou nada. Conta em aberto ou sem data vira paga na data do banco. Devolve quantos ligou.
create function public.conciliar(p_pares jsonb)
returns integer language plpgsql set search_path = '' as $$
declare total integer; ligados integer;
begin
  if jsonb_typeof(p_pares) <> 'array' or jsonb_array_length(p_pares) not between 1 and 5000 then
    raise exception 'Nada para conferir.' using errcode = 'P0001';
  end if;
  total := jsonb_array_length(p_pares);

  update public.extrato_itens i set transacao_id = t.id, ignorado = false
  from jsonb_to_recordset(p_pares) as p(item uuid, transacao uuid)
  join public.transacoes t on t.id = p.transacao
  where i.id = p.item and i.transacao_id is null and t.status <> 'cancelado'
    and public.efeito_na_conta(t.tipo, t.valor_centavos, t.conta_id, t.conta_destino_id, i.conta_id) = i.valor_centavos;
  get diagnostics ligados = row_count;
  if ligados <> total then
    raise exception 'Algum lançamento mudou enquanto você conferia. Atualize a página e tente de novo.' using errcode = 'P0001';
  end if;

  update public.transacoes t set status = 'pago', data = i.data
  from jsonb_to_recordset(p_pares) as p(item uuid, transacao uuid)
  join public.extrato_itens i on i.id = p.item
  where t.id = p.transacao and (t.status <> 'pago' or t.data is null);
  return ligados;
end $$;

revoke execute on function public.efeito_na_conta(public.tipo_movimento, bigint, uuid, uuid, uuid),
  public.saldos_das_contas(date), public.conciliar(jsonb) from public, anon;
grant execute on function public.efeito_na_conta(public.tipo_movimento, bigint, uuid, uuid, uuid),
  public.saldos_das_contas(date), public.conciliar(jsonb) to authenticated;
