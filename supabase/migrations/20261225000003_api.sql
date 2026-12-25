-- API para outros programas (v1). Cada chave vale para uma empresa, com permissão de ler ou de lançar, e age em nome de quem a criou.
-- O site guarda só o resumo (sha256) da chave. Toda leitura e gravação passa pelas funções daqui, que conferem a chave,
-- filtram pela empresa dela e param de valer quando a pessoa sai da empresa ou perde a permissão.

alter type public.origem_lancamento add value if not exists 'api';

create table public.chaves_api (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  criada_por uuid not null references public.usuarios (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 60),
  /** Começo da chave, para reconhecer na lista. */
  inicio text not null check (inicio ~ '^saldo_[0-9A-Za-z]{4}$'),
  resumo text not null unique check (resumo ~ '^[0-9a-f]{64}$'),
  pode_lancar boolean not null default false,
  criada_em timestamptz not null default now(),
  expira_em timestamptz not null,
  usada_em timestamptz,
  revogada_em timestamptz
);
create index chaves_api_empresa on public.chaves_api (empresa_id, criada_em desc);
create index chaves_api_dono on public.chaves_api (criada_por);
alter table public.chaves_api enable row level security;
revoke all on public.chaves_api from public, anon, authenticated;
grant select (id, empresa_id, criada_por, nome, inicio, pode_lancar, criada_em, expira_em, usada_em, revogada_em) on public.chaves_api to authenticated;
-- Cada um vê as suas; o administrador vê todas as da empresa.
create policy "chaves da empresa atual" on public.chaves_api for select to authenticated
  using (empresa_id = (select public.empresa_atual()) and (criada_por = (select auth.uid()) or (select public.eh_admin())));
create policy exige_duas_etapas on public.chaves_api as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

create table privado.uso_api (
  chave_id uuid not null references public.chaves_api (id) on delete cascade,
  minuto timestamptz not null,
  quantidade integer not null,
  primary key (chave_id, minuto)
);
revoke all on privado.uso_api from public, anon, authenticated;

/** Guarda uma chave nova. O servidor do site sorteia a chave e manda só o resumo dela. */
create function public.criar_chave_api(p_nome text, p_inicio text, p_resumo text, p_pode_lancar boolean, p_dias integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.empresa_atual();
  v_id uuid;
begin
  if auth.uid() is null or v_empresa is null or not public.mfa_ok() then raise exception 'não autorizado' using errcode = '42501'; end if;
  if p_pode_lancar and not public.pode_editar() then
    raise exception 'Seu acesso é só de consulta: a chave também só pode ler.' using errcode = 'P0001';
  end if;
  if p_dias is null or p_dias not between 1 and 366 then raise exception 'A validade vai de 1 dia a 1 ano.' using errcode = 'P0001'; end if;
  perform 1 from public.empresas where id = v_empresa for update;
  if (select count(*) from public.chaves_api c where c.empresa_id = v_empresa and c.revogada_em is null and c.expira_em > now()) >= 10 then
    raise exception 'A empresa já tem 10 chaves ativas. Desligue uma antes.' using errcode = 'P0001';
  end if;
  insert into public.chaves_api (empresa_id, criada_por, nome, inicio, resumo, pode_lancar, expira_em)
  values (v_empresa, auth.uid(), trim(p_nome), p_inicio, p_resumo, coalesce(p_pode_lancar, false), now() + make_interval(days => p_dias))
  returning id into v_id;
  return v_id;
end $$;

/** Desliga na hora. Quem criou desliga a sua; o administrador, qualquer uma da empresa. */
create function public.desligar_chave_api(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then raise exception 'não autorizado' using errcode = '42501'; end if;
  update public.chaves_api set revogada_em = now()
  where id = p_id and empresa_id = public.empresa_atual() and revogada_em is null and (criada_por = auth.uid() or public.eh_admin());
  return found;
end $$;
revoke execute on function public.criar_chave_api(text, text, text, boolean, integer), public.desligar_chave_api(uuid) from public, anon;
grant execute on function public.criar_chave_api(text, text, text, boolean, integer), public.desligar_chave_api(uuid) to authenticated;

/**
 * Confere a chave e devolve a linha dela. Os códigos PT4xx viram a resposta HTTP correspondente.
 * A partir daqui a transação age em nome do dono da chave: é ele que aparece no histórico.
 */
create function privado.entrar_com_chave(p_chave text, p_lancar boolean)
returns public.chaves_api language plpgsql security definer set search_path = '' as $$
declare
  c public.chaves_api;
  v_papel public.papel_membro;
  v_minuto timestamptz := date_trunc('minute', now());
  v_usos integer;
begin
  select * into c from public.chaves_api where resumo = encode(sha256(convert_to(coalesce(p_chave, ''), 'UTF8')), 'hex');
  if not found or c.revogada_em is not null or c.expira_em <= now() then
    raise exception 'Chave inválida, vencida ou desligada.' using errcode = 'PT401';
  end if;
  select m.papel into v_papel from public.membros m where m.empresa_id = c.empresa_id and m.usuario_id = c.criada_por;
  if v_papel is null then raise exception 'Chave inválida, vencida ou desligada.' using errcode = 'PT401'; end if;
  if p_lancar and (not c.pode_lancar or v_papel = 'visualizador') then
    raise exception 'Esta chave só pode ler.' using errcode = 'PT403';
  end if;

  insert into privado.uso_api as u (chave_id, minuto, quantidade) values (c.id, v_minuto, 1)
  on conflict (chave_id, minuto) do update set quantidade = u.quantidade + 1 returning quantidade into v_usos;
  if v_usos = 1 then delete from privado.uso_api where chave_id = c.id and minuto < v_minuto; end if;
  if v_usos > 120 then raise exception 'Muitos pedidos: o limite é de 120 por minuto.' using errcode = 'PT429'; end if;

  if c.usada_em is null or c.usada_em < now() - interval '5 minutes' then update public.chaves_api set usada_em = now() where id = c.id; end if;
  perform set_config('request.jwt.claim.sub', c.criada_por::text, true),
          set_config('request.jwt.claims', jsonb_build_object('sub', c.criada_por, 'aal', 'aal2')::text, true);
  return c;
end $$;
revoke execute on function privado.entrar_com_chave(text, boolean) from public;

/** Um lançamento como a API mostra. Os nomes daqui são o contrato da v1: só se acrescenta. */
create function privado.lancamento_da_api(t public.transacoes)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'tipo', t.tipo, 'valor_centavos', t.valor_centavos, 'data', t.data, 'vencimento', t.vencimento, 'descricao', t.descricao,
    'situacao', t.status, 'forma_pagamento', t.forma_pagamento, 'observacao', t.observacao, 'pagamento_de_fatura', t.eh_pagamento_fatura,
    'reembolso_de_id', t.reembolso_de_id,
    'categoria', (select jsonb_build_object('id', c.id, 'nome', c.nome) from public.categorias c where c.id = t.categoria_id),
    'conta', (select jsonb_build_object('id', c.id, 'nome', c.nome) from public.contas c where c.id = t.conta_id),
    'conta_destino', (select jsonb_build_object('id', c.id, 'nome', c.nome) from public.contas c where c.id = t.conta_destino_id),
    'pessoa', (select jsonb_build_object('id', p.id, 'nome', p.nome) from public.pessoas p where p.id = t.pessoa_id),
    'criado_em', t.criado_em)
$$;
revoke execute on function privado.lancamento_da_api(public.transacoes) from public;

/** Empresa, chave e cadastros: o que um programa precisa para começar. */
create function public.api_contexto(p_chave text, p_hoje date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.chaves_api := privado.entrar_com_chave(p_chave, false);
begin
  return jsonb_build_object(
    'empresa', (select jsonb_build_object('id', e.id, 'nome', e.nome) from public.empresas e where e.id = c.empresa_id),
    'chave', jsonb_build_object('nome', c.nome, 'pode_lancar', c.pode_lancar, 'expira_em', c.expira_em),
    'modo_cartao', (select u.modo_cartao from public.usuarios u where u.id = c.criada_por),
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.ordem, x.nome), '[]')
                     from public.categorias x where x.empresa_id = c.empresa_id and not x.arquivada),
    'contas', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo,
                   'saldo_centavos', x.saldo_inicial_centavos + coalesce((
                      select sum(public.efeito_na_conta(t.tipo, t.valor_centavos, t.conta_id, t.conta_destino_id, x.id)) from public.transacoes t
                      where t.empresa_id = x.empresa_id and (t.conta_id = x.id or (t.tipo = 'transferencia' and t.conta_destino_id = x.id))
                        and t.status = 'pago' and t.data <= p_hoje and (x.saldo_inicial_data is null or t.data >= x.saldo_inicial_data)), 0)
                 ) order by x.criado_em), '[]')
                 from public.contas x where x.empresa_id = c.empresa_id and not x.arquivada),
    'regras', (select coalesce(jsonb_agg(jsonb_build_object('padrao', r.padrao, 'categoria', x.nome)), '[]')
                 from public.regras_categorizacao r join public.categorias x on x.id = r.categoria_id where r.empresa_id = c.empresa_id));
end $$;

/**
 * Lista do mais novo para o mais antigo; os sem data vêm primeiro. O cursor é o último item da página anterior.
 * p_filtro: de, ate, tipo, situacao, categoria_id, conta_id, cursor_data, cursor_id, limite (até 1000).
 */
create function public.api_lancamentos(p_chave text, p_filtro jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.chaves_api := privado.entrar_com_chave(p_chave, false);
  f record;
begin
  select * into f from jsonb_to_record(coalesce(p_filtro, '{}')) as x(de date, ate date, tipo public.tipo_movimento, situacao public.status_lancamento,
    categoria_id uuid, conta_id uuid, cursor_data date, cursor_id uuid, limite integer);
  return coalesce((
    select jsonb_agg(privado.lancamento_da_api(l.t) order by coalesce((l.t).data, 'infinity') desc, (l.t).id desc)
    from (
      select t from public.transacoes t
      where t.empresa_id = c.empresa_id
        and (f.de is null or t.data >= f.de) and (f.ate is null or t.data <= f.ate)
        and (f.tipo is null or t.tipo = f.tipo)
        and (case when f.situacao is null then t.status <> 'cancelado' else t.status = f.situacao end)
        and (f.categoria_id is null or t.categoria_id = f.categoria_id)
        and (f.conta_id is null or t.conta_id = f.conta_id or t.conta_destino_id = f.conta_id)
        and (f.cursor_id is null or (coalesce(t.data, 'infinity'), t.id) < (coalesce(f.cursor_data, 'infinity'), f.cursor_id))
      order by coalesce(t.data, 'infinity') desc, t.id desc
      limit least(greatest(coalesce(f.limite, 50), 1), 1000)
    ) l), '[]');
end $$;

create function public.api_lancamento(p_chave text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.chaves_api := privado.entrar_com_chave(p_chave, false);
begin
  return (select privado.lancamento_da_api(t) from public.transacoes t where t.empresa_id = c.empresa_id and t.id = p_id);
end $$;

/**
 * Grava uma linha (ou uma por parcela), já montada pelas mesmas regras do site. A primeira leva o código de envio:
 * repetir o pedido devolve o que já foi gravado. Se já existe um igual e p_permitir_igual é falso, recusa (409).
 */
create function public.api_lancar(p_chave text, p_linhas jsonb, p_pessoa text, p_pessoa_normalizada text, p_permitir_igual boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.chaves_api := privado.entrar_com_chave(p_chave, true);
  v_envio uuid;
  v_pessoa uuid;
  v_ids uuid[];
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) not between 1 and 24 then
    raise exception 'Nada para lançar.' using errcode = 'PT422';
  end if;
  v_envio := (p_linhas -> 0 ->> 'envio_id')::uuid;
  if v_envio is not null then
    -- Dois pedidos iguais ao mesmo tempo: o segundo espera e encontra o primeiro.
    perform pg_advisory_xact_lock(hashtextextended(c.empresa_id::text || v_envio::text, 0));
    select array[t.id] into v_ids from public.transacoes t where t.empresa_id = c.empresa_id and t.envio_id = v_envio;
    if v_ids is not null then
      return jsonb_build_object('repetido', true, 'lancamentos', (select jsonb_agg(privado.lancamento_da_api(t)) from public.transacoes t where t.id = any (v_ids)));
    end if;
  end if;
  if not coalesce(p_permitir_igual, false) and exists (
    select 1 from public.transacoes t where t.empresa_id = c.empresa_id and t.chave_dedup = p_linhas -> 0 ->> 'chave_dedup' and t.status <> 'cancelado') then
    raise exception 'Já existe um lançamento igual: mesma data, valor, descrição e conta.' using errcode = 'PT409';
  end if;
  if coalesce(p_pessoa_normalizada, '') <> '' then
    insert into public.pessoas (empresa_id, usuario_id, nome, nome_normalizado) values (c.empresa_id, c.criada_por, p_pessoa, p_pessoa_normalizada)
    on conflict (empresa_id, nome_normalizado) do nothing;
    select p.id into v_pessoa from public.pessoas p where p.empresa_id = c.empresa_id and p.nome_normalizado = p_pessoa_normalizada;
  end if;
  with novas as (
    insert into public.transacoes (empresa_id, usuario_id, origem, tipo, valor_centavos, data, hora, vencimento, descricao, descricao_normalizada,
      conta_id, conta_destino_id, categoria_id, pessoa_id, forma_pagamento, observacao, status, eh_pagamento_fatura, chave_dedup, envio_id)
    select c.empresa_id, c.criada_por, 'api', l.tipo, l.valor_centavos, l.data, l.hora, l.vencimento, l.descricao, l.descricao_normalizada,
      l.conta_id, l.conta_destino_id, l.categoria_id, v_pessoa, l.forma_pagamento, l.observacao, coalesce(l.status, 'pago'),
      coalesce(l.eh_pagamento_fatura, false), l.chave_dedup, l.envio_id
    from jsonb_populate_recordset(null::public.transacoes, p_linhas) l
    returning id)
  select array_agg(id) into v_ids from novas;
  return jsonb_build_object('repetido', false, 'lancamentos',
    (select jsonb_agg(privado.lancamento_da_api(t) order by t.data) from public.transacoes t where t.id = any (v_ids)));
end $$;

/** Cancela (nada é apagado): sai dos totais e fica no histórico. Devolve o lançamento, ou null se não existe. */
create function public.api_cancelar(p_chave text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.chaves_api := privado.entrar_com_chave(p_chave, true);
begin
  update public.transacoes set status = 'cancelado' where empresa_id = c.empresa_id and id = p_id and status <> 'cancelado';
  return (select privado.lancamento_da_api(t) from public.transacoes t where t.empresa_id = c.empresa_id and t.id = p_id);
end $$;

revoke execute on function public.api_contexto(text, date), public.api_lancamentos(text, jsonb), public.api_lancamento(text, uuid),
  public.api_lancar(text, jsonb, text, text, boolean), public.api_cancelar(text, uuid) from public, authenticated;
grant execute on function public.api_contexto(text, date), public.api_lancamentos(text, jsonb), public.api_lancamento(text, uuid),
  public.api_lancar(text, jsonb, text, text, boolean), public.api_cancelar(text, uuid) to anon;
