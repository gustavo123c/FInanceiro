-- Módulo financeiro, fase 1: titulares, clientes/fornecedores, conferência, cancelamento no lugar de exclusão,
-- importação única de extratos (OFX, CSV e provedor), rejeições da conciliação e documentos em qualquer cadastro.
-- Só acrescenta: nenhuma linha existente é apagada ou reescrita.

-- ============================================================== titulares (a empresa ou a pessoa dona da conta)
create table public.titulares (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('pf', 'pj')),
  -- Só os dígitos/letras: 11 (CPF) ou 14 (CNPJ, que pode ter letras). O dígito verificador é conferido no servidor.
  documento text,
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint titulares_documento check (
    documento is null or (tipo = 'pf' and documento ~ '^\d{11}$') or (tipo = 'pj' and documento ~ '^[0-9A-Z]{12}\d{2}$')
  ),
  constraint titulares_empresa_id_key unique (empresa_id, id),
  constraint titulares_nome_key unique (empresa_id, nome),
  constraint titulares_documento_key unique (empresa_id, documento)
);
create index titulares_usuario on public.titulares (usuario_id);

-- ============================================================== conexões com instituições
create table public.conexoes_bancarias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  -- Nome do provedor no código (src/lib/bancos). Hoje só existe "simulado".
  provedor text not null check (provedor ~ '^[a-z0-9_-]{2,30}$'),
  instituicao text not null check (length(trim(instituicao)) between 1 and 80),
  externo_id text not null check (length(externo_id) between 1 and 200),
  situacao text not null default 'ativa' check (situacao in ('ativa', 'desconectada')),
  criado_em timestamptz not null default now(),
  desconectada_em timestamptz,
  constraint conexoes_empresa_id_key unique (empresa_id, id),
  constraint conexoes_desconectada check ((situacao = 'desconectada') = (desconectada_em is not null))
);
create index conexoes_usuario on public.conexoes_bancarias (usuario_id);

-- ============================================================== colunas novas nos cadastros
alter table public.contas
  add column titular_id uuid,
  -- Só o final, para reconhecer a conta. O número completo não é guardado.
  add column final_conta text check (final_conta is null or final_conta ~ '^[0-9Xx-]{1,6}$'),
  add column conexao_id uuid,
  add column conta_externa text check (length(conta_externa) <= 200),
  add constraint contas_titular_fk foreign key (empresa_id, titular_id)
    references public.titulares (empresa_id, id) on delete set null (titular_id),
  add constraint contas_conexao_fk foreign key (empresa_id, conexao_id)
    references public.conexoes_bancarias (empresa_id, id) on delete set null (conexao_id);
create index contas_titular on public.contas (empresa_id, titular_id);
create unique index contas_externa_unica on public.contas (empresa_id, conexao_id, conta_externa) where conexao_id is not null;

alter table public.pessoas
  add column tipo text not null default 'outro' check (tipo in ('cliente', 'fornecedor', 'ambos', 'outro')),
  add column documento text check (documento is null or documento ~ '^(\d{11}|[0-9A-Z]{12}\d{2})$'),
  add column email text check (length(email) <= 120),
  add column telefone text check (length(telefone) <= 30),
  add column arquivada boolean not null default false;

-- ============================================================== lançamentos: conferido, cancelado e reaberto
alter table public.transacoes
  add column conferido boolean not null default false,
  -- Situação antes de cancelar, para "Desfazer" voltar ao que era.
  add column status_antes public.status_lancamento;
create index transacoes_empresa_vencimento on public.transacoes (empresa_id, vencimento) where vencimento is not null;

create function public.transacao_ao_mudar()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' then
    new.status_antes := old.status;
  elsif new.status <> 'cancelado' then
    new.status_antes := null;
  end if;
  -- Mudou o que foi conferido? Precisa conferir de novo.
  if old.conferido and new.conferido
     and (new.valor_centavos, new.tipo, new.conta_id, new.conta_destino_id) is distinct from (old.valor_centavos, old.tipo, old.conta_id, old.conta_destino_id) then
    new.conferido := false;
  end if;
  return new;
end $$;
create trigger ao_mudar before update on public.transacoes
  for each row execute function public.transacao_ao_mudar();

-- Cancelar devolve o item do extrato para as pendências.
create function public.transacao_cancelada()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.extrato_itens set transacao_id = null where empresa_id = new.empresa_id and transacao_id = new.id;
  return null;
end $$;
create trigger soltar_do_extrato after update of status on public.transacoes
  for each row when (new.status = 'cancelado' and old.status <> 'cancelado') execute function public.transacao_cancelada();

/** Desfaz o cancelamento: cada lançamento volta à situação que tinha. Devolve quantos voltaram. */
create function public.reabrir_lancamentos(p_ids uuid[])
returns integer language plpgsql set search_path = '' as $$
declare n integer;
begin
  update public.transacoes set status = coalesce(status_antes, 'pendente') where id = any (p_ids) and status = 'cancelado';
  get diagnostics n = row_count;
  return n;
end $$;

-- ============================================================== extratos: origem, cancelamento e histórico
alter table public.extratos
  add column origem text not null default 'ofx' check (origem ~ '^[a-z0-9_-]{2,30}$'),
  add column cancelado_em timestamptz;

alter table public.extrato_itens
  -- Código do provedor, quando ele dá um: o mesmo código nunca entra duas vezes na conta.
  add column externo_id text check (length(externo_id) <= 200),
  add column cancelado boolean not null default false,
  -- Como estava o lançamento antes de ligar, se ligar mudou alguma coisa.
  add column antes_status public.status_lancamento,
  add column antes_data date;
create unique index extrato_itens_externo on public.extrato_itens (conta_id, externo_id) where externo_id is not null;

create table public.sincronizacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  conta_id uuid not null,
  conexao_id uuid,
  extrato_id uuid,
  origem text not null check (origem ~ '^[a-z0-9_-]{2,30}$'),
  iniciada_em timestamptz not null,
  terminada_em timestamptz not null,
  situacao text not null check (situacao in ('concluida', 'com_erros', 'falhou')),
  importadas integer not null default 0 check (importadas >= 0),
  ignoradas integer not null default 0 check (ignoradas >= 0),
  com_erro integer not null default 0 check (com_erro >= 0),
  -- [{"linha": 12, "motivo": "Data inválida"}]: nunca o conteúdo da linha.
  erros jsonb not null default '[]' check (jsonb_typeof(erros) = 'array'),
  mensagem text check (length(mensagem) <= 200),
  constraint sincronizacoes_ordem check (iniciada_em <= terminada_em),
  constraint sincronizacoes_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete cascade,
  constraint sincronizacoes_conexao_fk foreign key (empresa_id, conexao_id)
    references public.conexoes_bancarias (empresa_id, id) on delete set null (conexao_id),
  constraint sincronizacoes_extrato_fk foreign key (empresa_id, extrato_id)
    references public.extratos (empresa_id, id) on delete set null (extrato_id)
);
create index sincronizacoes_empresa on public.sincronizacoes (empresa_id, iniciada_em desc);
create index sincronizacoes_conta on public.sincronizacoes (empresa_id, conta_id, iniciada_em desc);
create index sincronizacoes_conexao on public.sincronizacoes (empresa_id, conexao_id);
create index sincronizacoes_extrato on public.sincronizacoes (empresa_id, extrato_id);
create index sincronizacoes_usuario on public.sincronizacoes (usuario_id);

alter table public.extrato_itens add constraint extrato_itens_empresa_id_key unique (empresa_id, id);

-- "Não é este": a sugestão recusada não volta a aparecer.
create table public.conciliacao_rejeicoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  item_id uuid not null,
  transacao_id uuid not null,
  criado_em timestamptz not null default now(),
  constraint rejeicoes_par unique (item_id, transacao_id),
  constraint rejeicoes_item_fk foreign key (empresa_id, item_id) references public.extrato_itens (empresa_id, id) on delete cascade,
  constraint rejeicoes_transacao_fk foreign key (empresa_id, transacao_id) references public.transacoes (empresa_id, id) on delete cascade
);
create index rejeicoes_item on public.conciliacao_rejeicoes (empresa_id, item_id);
create index rejeicoes_transacao on public.conciliacao_rejeicoes (empresa_id, transacao_id);
create index rejeicoes_usuario on public.conciliacao_rejeicoes (usuario_id);

-- ============================================================== documentos em qualquer registro
alter table public.anexos
  add column conta_id uuid,
  add column extrato_id uuid,
  add column titular_id uuid,
  add column pessoa_id uuid,
  add column empreendimento_id uuid,
  add constraint anexos_conta_fk foreign key (empresa_id, conta_id) references public.contas (empresa_id, id) on delete set null (conta_id),
  add constraint anexos_extrato_fk foreign key (empresa_id, extrato_id) references public.extratos (empresa_id, id) on delete set null (extrato_id),
  add constraint anexos_titular_fk foreign key (empresa_id, titular_id) references public.titulares (empresa_id, id) on delete set null (titular_id),
  add constraint anexos_pessoa_fk foreign key (empresa_id, pessoa_id) references public.pessoas (empresa_id, id) on delete set null (pessoa_id),
  add constraint anexos_empreendimento_fk foreign key (empresa_id, empreendimento_id)
    references public.empreendimentos (empresa_id, id) on delete set null (empreendimento_id),
  add constraint anexos_um_registro check (num_nonnulls(transacao_id, conta_id, extrato_id, titular_id, pessoa_id, empreendimento_id) <= 1),
  drop constraint anexos_categoria_check,
  add constraint anexos_categoria_check check (categoria in ('comprovante', 'nota', 'boleto', 'contrato', 'extrato', 'relatorio', 'outro'));
create index anexos_conta on public.anexos (empresa_id, conta_id) where conta_id is not null;
create index anexos_extrato on public.anexos (empresa_id, extrato_id) where extrato_id is not null;
create index anexos_titular on public.anexos (empresa_id, titular_id) where titular_id is not null;
create index anexos_pessoa on public.anexos (empresa_id, pessoa_id) where pessoa_id is not null;
create index anexos_empreendimento on public.anexos (empresa_id, empreendimento_id) where empreendimento_id is not null;

-- ============================================================== acesso às tabelas novas
do $$
declare t text;
begin
  foreach t in array array['titulares', 'conexoes_bancarias', 'sincronizacoes', 'conciliacao_rejeicoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy "ler da empresa atual" on public.%I for select to authenticated
                      using (empresa_id = (select public.empresa_atual()))', t);
    execute format('create policy "editar na empresa atual" on public.%I for all to authenticated
                      using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
                      with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))', t);
    execute format('create policy exige_duas_etapas on public.%I as restrictive for all to authenticated
                      using (public.mfa_ok()) with check (public.mfa_ok())', t);
  end loop;

  -- Registro financeiro e cadastro não são apagados pela API: cancelam, arquivam ou desconectam.
  foreach t in array array['transacoes', 'contas', 'centros_custo', 'empreendimentos', 'titulares', 'importacoes',
                           'conexoes_bancarias', 'extratos', 'extrato_itens', 'sincronizacoes'] loop
    execute format('revoke delete, truncate on public.%I from authenticated', t);
  end loop;

  foreach t in array array['pessoas', 'titulares', 'conexoes_bancarias', 'conciliacao_rejeicoes'] loop
    execute format('create trigger auditar after insert or update or delete on public.%I
                      for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

-- Extrato e histórico de sincronização só entram pelas funções abaixo: ninguém escreve um "extrato do banco" à mão.
revoke insert on public.extratos, public.extrato_itens from authenticated;
revoke insert, update on public.sincronizacoes from authenticated;

-- Ligar, separar e ignorar ficam no histórico. A importação não (já está em sincronizacoes).
create trigger auditar after update on public.extrato_itens
  for each row when (old.transacao_id is distinct from new.transacao_id or old.ignorado <> new.ignorado)
  execute function public.registrar_auditoria();

-- Consulta é só leitura: nem comentar.
drop policy "comentar na empresa atual" on public.comentarios;
create policy "comentar na empresa atual" on public.comentarios for insert to authenticated
  with check (empresa_id = (select public.empresa_atual()) and autor_id = (select auth.uid()) and (select public.pode_editar()));
drop policy "apagar o proprio comentario" on public.comentarios;
create policy "apagar o proprio comentario" on public.comentarios for delete to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar())
    and (autor_id = (select auth.uid()) or (select public.eh_admin())));

-- O histórico não muda: nem pela API, nem por uma função do site.
revoke insert, update, delete, truncate on public.auditoria from authenticated, anon;
create function public.auditoria_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'O histórico de alterações não pode ser mudado.' using errcode = '42501';
end $$;
create trigger imutavel before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();

-- ============================================================== conciliação: desfazer devolve o lançamento como era
create function public.item_ao_ligar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.transacao_id is not null and new.transacao_id is distinct from old.transacao_id then
    select status, data into t from public.transacoes where empresa_id = new.empresa_id and id = new.transacao_id;
    if t.status <> 'pago' or t.data is null then
      new.antes_status := t.status;
      new.antes_data := t.data;
    else
      new.antes_status := null;
      new.antes_data := null;
    end if;
  elsif new.transacao_id is null then
    new.antes_status := null;
    new.antes_data := null;
  end if;
  return new;
end $$;
create trigger ao_ligar before update of transacao_id on public.extrato_itens
  for each row execute function public.item_ao_ligar();

create function public.item_separado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Só volta se ninguém mexeu depois e se o outro lado (transferência) não continua ligado.
  update public.transacoes t set status = old.antes_status, data = old.antes_data
  where t.empresa_id = old.empresa_id and t.id = old.transacao_id and t.status = 'pago' and t.data = old.data
    and not exists (select 1 from public.extrato_itens i where i.empresa_id = old.empresa_id and i.transacao_id = t.id);
  return null;
end $$;
create trigger separado after update of transacao_id on public.extrato_itens
  for each row when (old.transacao_id is not null and new.transacao_id is null and old.antes_status is not null)
  execute function public.item_separado();

-- ============================================================== importação
/**
 * Única porta de entrada de transações do banco, qualquer que seja a origem. Tudo ou nada.
 * p: { conta_id, origem, conexao_id?, iniciada_em, nome_arquivo, conta_banco?, inicio, fim, saldo_centavos?, saldo_data?,
 *      itens: [{ data, valor, descricao, base, externo_id? }], erros: [{ linha, motivo }], com_erro }
 * "base" é data|valor|descrição normalizada. Os iguais do mesmo dia são numerados: reimportar não duplica,
 * e duas compras iguais no mesmo dia continuam sendo duas.
 */
create function public.importar_extrato(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.empresa_atual();
  v_conta uuid := (p ->> 'conta_id')::uuid;
  v_origem text := p ->> 'origem';
  v_conexao uuid := (p ->> 'conexao_id')::uuid;
  v_com_erro integer := coalesce((p ->> 'com_erro')::integer, 0);
  v_extrato uuid;
  v_sinc uuid;
  v_novas integer := 0;
  v_ignoradas integer := 0;
  r record;
  x record;
  n integer;
begin
  if v_empresa is null or not public.pode_editar() or not public.mfa_ok() then
    raise exception 'não autorizado' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'itens') is distinct from 'array' or jsonb_array_length(p -> 'itens') > 5000 then
    raise exception 'O extrato tem itens demais. Importe um período menor.' using errcode = 'P0001';
  end if;
  -- Trava a conta: duas importações ao mesmo tempo entram uma depois da outra.
  perform 1 from public.contas where empresa_id = v_empresa and id = v_conta for update;
  if not found then raise exception 'Conta não encontrada.' using errcode = 'P0001'; end if;
  if v_conexao is not null
     and not exists (select 1 from public.contas where empresa_id = v_empresa and id = v_conta and conexao_id = v_conexao) then
    raise exception 'Essa conta não está ligada a essa conexão.' using errcode = 'P0001';
  end if;

  insert into public.extratos (empresa_id, conta_id, origem, nome_arquivo, conta_banco, inicio, fim, saldo_centavos, saldo_data)
  values (v_empresa, v_conta, v_origem, p ->> 'nome_arquivo', p ->> 'conta_banco', (p ->> 'inicio')::date, (p ->> 'fim')::date,
    (p ->> 'saldo_centavos')::bigint, (p ->> 'saldo_data')::date)
  returning id into v_extrato;

  for r in
    select i.data, i.valor, i.descricao, i.base, i.externo_id, row_number() over (partition by i.base order by i.ordem) as n
    from (
      select (j ->> 'data')::date as data, (j ->> 'valor')::bigint as valor, j ->> 'descricao' as descricao,
        j ->> 'base' as base, nullif(j ->> 'externo_id', '') as externo_id, ordem
      from jsonb_array_elements(p -> 'itens') with ordinality as e(j, ordem)
    ) i
    order by i.ordem
  loop
    if r.externo_id is not null then
      select id, cancelado into x from public.extrato_itens where conta_id = v_conta and externo_id = r.externo_id;
      if found then
        if x.cancelado then
          update public.extrato_itens set cancelado = false, ignorado = false, extrato_id = v_extrato where id = x.id;
          v_novas := v_novas + 1;
        else
          v_ignoradas := v_ignoradas + 1;
        end if;
        continue;
      end if;
    end if;
    n := r.n;
    loop
      select id, cancelado, externo_id into x from public.extrato_itens where conta_id = v_conta and chave = r.base || '|' || n;
      if not found then
        insert into public.extrato_itens (empresa_id, extrato_id, conta_id, data, valor_centavos, descricao, chave, externo_id)
        values (v_empresa, v_extrato, v_conta, r.data, r.valor, r.descricao, r.base || '|' || n, r.externo_id);
        v_novas := v_novas + 1;
        exit;
      elsif r.externo_id is not null and x.externo_id is not null then
        n := n + 1; -- o banco diz que são duas transações diferentes, embora iguais
      elsif x.cancelado then
        update public.extrato_itens set cancelado = false, ignorado = false, extrato_id = v_extrato,
          externo_id = coalesce(externo_id, r.externo_id) where id = x.id;
        v_novas := v_novas + 1;
        exit;
      else
        if r.externo_id is not null then update public.extrato_itens set externo_id = r.externo_id where id = x.id; end if;
        v_ignoradas := v_ignoradas + 1;
        exit;
      end if;
    end loop;
  end loop;

  insert into public.sincronizacoes (empresa_id, conta_id, conexao_id, extrato_id, origem, iniciada_em, terminada_em, situacao,
    importadas, ignoradas, com_erro, erros)
  values (v_empresa, v_conta, v_conexao, v_extrato, v_origem,
    least(coalesce((p ->> 'iniciada_em')::timestamptz, now()), clock_timestamp()), clock_timestamp(),
    case when v_com_erro > 0 then 'com_erros' else 'concluida' end, v_novas, v_ignoradas, v_com_erro, coalesce(p -> 'erros', '[]'))
  returning id into v_sinc;

  return jsonb_build_object('extrato', v_extrato, 'sincronizacao', v_sinc, 'importadas', v_novas, 'ignoradas', v_ignoradas, 'com_erro', v_com_erro);
end $$;

/** Guarda no histórico uma sincronização que não deu certo (nada foi importado). */
create function public.registrar_falha_sincronizacao(p_conta uuid, p_conexao uuid, p_origem text, p_iniciada_em timestamptz, p_mensagem text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar() or not public.mfa_ok() then raise exception 'não autorizado' using errcode = '42501'; end if;
  insert into public.sincronizacoes (empresa_id, conta_id, conexao_id, origem, iniciada_em, terminada_em, situacao, mensagem)
  values (public.empresa_atual(), p_conta, p_conexao, p_origem, least(p_iniciada_em, clock_timestamp()), clock_timestamp(), 'falhou', left(p_mensagem, 200));
end $$;

/** Cancela um extrato importado: os itens saem das contas e os lançamentos continuam. Importar de novo traz tudo de volta. */
create function public.cancelar_extrato(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_empresa uuid := public.empresa_atual();
begin
  if not public.pode_editar() or not public.mfa_ok() then raise exception 'não autorizado' using errcode = '42501'; end if;
  update public.extratos set cancelado_em = now() where empresa_id = v_empresa and id = p_id and cancelado_em is null;
  if not found then raise exception 'Extrato não encontrado.' using errcode = 'P0001'; end if;
  update public.extrato_itens set transacao_id = null, cancelado = true where empresa_id = v_empresa and extrato_id = p_id;
end $$;

-- O saldo do banco e as pendências não contam extratos cancelados.
create or replace function public.saldos_das_contas(p_hoje date)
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
      where i.empresa_id = c.empresa_id and i.conta_id = c.id and i.transacao_id is null and not i.ignorado and not i.cancelado)
  from public.contas c
  left join lateral (
    select x.saldo_centavos, x.saldo_data from public.extratos x
    where x.empresa_id = c.empresa_id and x.conta_id = c.id and x.saldo_data is not null and x.cancelado_em is null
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

revoke execute on function public.transacao_ao_mudar(), public.transacao_cancelada(), public.item_ao_ligar(), public.item_separado(),
  public.auditoria_imutavel() from public, anon, authenticated;
revoke execute on function public.reabrir_lancamentos(uuid[]), public.importar_extrato(jsonb), public.cancelar_extrato(uuid),
  public.registrar_falha_sincronizacao(uuid, uuid, text, timestamptz, text) from public, anon;
grant execute on function public.reabrir_lancamentos(uuid[]), public.importar_extrato(jsonb), public.cancelar_extrato(uuid),
  public.registrar_falha_sincronizacao(uuid, uuid, text, timestamptz, text) to authenticated;
