-- Operações de dinheiro que precisam acontecer inteiras ou não acontecer, e envio que o banco aceita uma vez só.
-- As funções rodam com a permissão de quem chama: o RLS (empresa atual, papel, duas etapas) continua valendo.

-- 1. Envio único. O aparelho cria um código para cada "Salvar"; se a internet cair e o pedido for repetido,
--    o banco recusa o segundo. Nas compras parceladas o código fica na primeira parcela (o insert é um só).
alter table public.transacoes add column envio_id uuid;
create unique index transacoes_envio_unico on public.transacoes (empresa_id, envio_id) where envio_id is not null;

-- 2. Lançar uma conta fixa: cria o lançamento e avança a data na mesma transação.
--    p_data é a data que a pessoa viu na tela: o segundo clique chega com a data velha e é recusado.
create function public.lancar_recorrencia(p_id uuid, p_data date, p_descricao_normalizada text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  r public.recorrencias;
  v_conta uuid;
  v_proxima date;
  v_mes date;
  v_novo uuid;
begin
  select * into r from public.recorrencias where id = p_id for update;
  if not found then
    raise exception 'Recorrência não encontrada. Atualize a página.' using errcode = 'P0001';
  end if;
  if not r.ativa then
    raise exception 'Essa recorrência está pausada.' using errcode = 'P0001';
  end if;
  if r.proxima_data <> p_data then
    raise exception 'Esse período já foi lançado. Atualize a página.' using errcode = 'P0001';
  end if;

  v_conta := coalesce(r.conta_id, (select c.id from public.contas c
    where c.empresa_id = r.empresa_id and not c.arquivada order by c.criado_em limit 1));

  insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, categoria_id, pessoa_id, conta_id,
    forma_pagamento, origem, recorrencia_id, chave_dedup)
  values (r.tipo, r.valor_centavos, r.proxima_data, r.descricao, p_descricao_normalizada, r.categoria_id, r.pessoa_id, v_conta,
    r.forma_pagamento, 'recorrencia', r.id,
    concat_ws('|', to_char(r.proxima_data, 'YYYY-MM-DD'), r.valor_centavos, p_descricao_normalizada, coalesce(v_conta::text, '')))
  returning id into v_novo;

  if r.frequencia = 'semanal' then
    v_proxima := r.proxima_data + 7;
  else
    -- Dia 31 vira o último dia nos meses curtos e volta a ser 31 depois: vale o dia cadastrado, não o da última data.
    v_mes := (date_trunc('month', r.proxima_data::timestamp) + case r.frequencia when 'anual' then interval '1 year' else interval '1 month' end)::date;
    v_proxima := v_mes + least(coalesce(r.dia, extract(day from r.proxima_data)::int),
      extract(day from (v_mes::timestamp + interval '1 month - 1 day'))::int) - 1;
  end if;
  update public.recorrencias set proxima_data = v_proxima where id = r.id;
  return v_novo;
end $$;

-- 3. Receber (ou pagar) o que está na espera, inteiro ou em parte. Devolve o lançamento criado (null se foi inteiro).
--    p_esperado é o valor que a pessoa viu: o segundo clique, ou repetir depois de uma queda, chega com o valor velho e é recusado.
create function public.receber_da_espera(p_id uuid, p_data date, p_valor bigint, p_esperado bigint)
returns table (novo_id uuid, valor_antes bigint)
language plpgsql
set search_path = ''
as $$
declare
  t public.transacoes;
begin
  select * into t from public.transacoes where id = p_id for update;
  if not found then
    raise exception 'Lançamento não encontrado. Atualize a página.' using errcode = 'P0001';
  end if;
  if t.data is not null or t.status = 'cancelado' then
    raise exception 'Esse lançamento não está mais na espera. Atualize a página.' using errcode = 'P0001';
  end if;
  if p_data is null or p_valor is null or p_valor <= 0 then
    raise exception 'Informe a data e um valor maior que zero.' using errcode = 'P0001';
  end if;
  if p_valor > t.valor_centavos then
    raise exception 'O valor recebido é maior que o esperado. Atualize a página.' using errcode = 'P0001';
  end if;
  if p_esperado is distinct from t.valor_centavos then
    raise exception 'O valor na espera já mudou. Atualize a página e confira.' using errcode = 'P0001';
  end if;
  valor_antes := t.valor_centavos;

  if p_valor = t.valor_centavos then
    update public.transacoes set data = p_data,
      chave_dedup = concat_ws('|', to_char(p_data, 'YYYY-MM-DD'), t.valor_centavos, t.descricao_normalizada, coalesce(t.conta_id::text, ''))
    where id = t.id;
    return next;
    return;
  end if;

  insert into public.transacoes (tipo, valor_centavos, data, descricao, descricao_normalizada, conta_id, conta_destino_id, categoria_id,
    pessoa_id, forma_pagamento, origem, reembolso_de_id, eh_pagamento_fatura, recorrencia_id, confianca, observacao, status, prioridade,
    responsavel_id, vencimento, centro_custo_id, empreendimento_id, chave_dedup)
  values (t.tipo, p_valor, p_data, t.descricao, t.descricao_normalizada, t.conta_id, t.conta_destino_id, t.categoria_id,
    t.pessoa_id, t.forma_pagamento, 'manual', t.reembolso_de_id, t.eh_pagamento_fatura, t.recorrencia_id, t.confianca, t.observacao, t.status, t.prioridade,
    t.responsavel_id, t.vencimento, t.centro_custo_id, t.empreendimento_id,
    concat_ws('|', to_char(p_data, 'YYYY-MM-DD'), p_valor, t.descricao_normalizada, coalesce(t.conta_id::text, '')))
  returning id into novo_id;
  update public.transacoes set valor_centavos = t.valor_centavos - p_valor,
    chave_dedup = concat_ws('|', 'sem-data', t.valor_centavos - p_valor, t.descricao_normalizada, coalesce(t.conta_id::text, ''))
  where id = t.id;
  return next;
end $$;

-- 4. Desfazer o item 3. Só se ninguém mexeu nos dois lançamentos depois: o total tem de continuar o mesmo.
create function public.desfazer_recebimento(p_id uuid, p_novo uuid, p_valor_antes bigint)
returns void
language plpgsql
set search_path = ''
as $$
declare
  t public.transacoes;
  n public.transacoes;
begin
  select * into t from public.transacoes where id = p_id for update;
  if not found or t.status = 'cancelado' then
    raise exception 'O lançamento mudou depois. Atualize a página.' using errcode = 'P0001';
  end if;
  if p_novo is null then
    if t.data is null or t.valor_centavos <> p_valor_antes then
      raise exception 'O lançamento mudou depois. Atualize a página.' using errcode = 'P0001';
    end if;
  else
    select * into n from public.transacoes where id = p_novo and id <> p_id for update;
    if not found or n.status = 'cancelado' or t.data is not null or n.descricao_normalizada <> t.descricao_normalizada
       or t.valor_centavos + n.valor_centavos <> p_valor_antes then
      raise exception 'O lançamento mudou depois. Atualize a página.' using errcode = 'P0001';
    end if;
    update public.transacoes set status = 'cancelado' where id = n.id;
  end if;
  update public.transacoes set data = null, valor_centavos = p_valor_antes,
    chave_dedup = concat_ws('|', 'sem-data', p_valor_antes, t.descricao_normalizada, coalesce(t.conta_id::text, ''))
  where id = t.id;
end $$;

revoke execute on function public.lancar_recorrencia(uuid, date, text), public.receber_da_espera(uuid, date, bigint, bigint),
  public.desfazer_recebimento(uuid, uuid, bigint) from public, anon;
grant execute on function public.lancar_recorrencia(uuid, date, text), public.receber_da_espera(uuid, date, bigint, bigint),
  public.desfazer_recebimento(uuid, uuid, bigint) to authenticated;
