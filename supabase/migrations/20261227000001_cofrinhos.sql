-- Cofrinhos: um objetivo com valor e prazo. O dinheiro guardado são os próprios lançamentos ligados a ele:
-- investimento põe, entrada tira. Aqui não há um segundo saldo para divergir do resto do site.
-- Só acrescenta: nenhuma linha existente é apagada ou reescrita.
create table public.cofrinhos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  nome text not null check (length(trim(nome)) between 1 and 60),
  objetivo_centavos bigint not null check (objetivo_centavos between 1 and 10000000000),
  -- O que já estava guardado antes de criar o cofrinho: não mexe no saldo do mês.
  inicial_centavos bigint not null default 0 check (inicial_centavos between 0 and 10000000000),
  prazo date,
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint cofrinhos_empresa_id_key unique (empresa_id, id)
);
create index cofrinhos_usuario on public.cofrinhos (usuario_id);

alter table public.transacoes
  add column cofrinho_id uuid,
  add constraint transacoes_cofrinho_fk foreign key (empresa_id, cofrinho_id)
    references public.cofrinhos (empresa_id, id) on delete set null (cofrinho_id);
create index transacoes_cofrinho on public.transacoes (empresa_id, cofrinho_id) where cofrinho_id is not null;

-- As mesmas regras das outras tabelas: lê quem é da empresa, altera quem edita, vale a verificação em duas etapas,
-- o autor é quem está logado e tudo vai para o histórico. Cofrinho não se apaga: arquiva.
alter table public.cofrinhos enable row level security;
revoke all on public.cofrinhos from anon;
create policy "ler da empresa atual" on public.cofrinhos for select to authenticated
  using (empresa_id = (select public.empresa_atual()));
create policy "criar na empresa atual" on public.cofrinhos for insert to authenticated
  with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()));
create policy "alterar na empresa atual" on public.cofrinhos for update to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
  with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()));
create policy exige_duas_etapas on public.cofrinhos as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());
grant select, insert, update on public.cofrinhos to authenticated;
revoke delete, truncate on public.cofrinhos from authenticated;
create trigger autor_verdadeiro before insert or update on public.cofrinhos
  for each row execute function public.autor_verdadeiro();
create trigger auditar after insert or update or delete on public.cofrinhos
  for each row execute function public.registrar_auditoria();

-- O resumo de domingo passa a dizer onde a semana pesou e quanto ainda dá para gastar.
do $$
declare
  def text := pg_get_functiondef('public.dados_avisos(text)'::regprocedure);
  ancora text := '''semana'', (';
  novo text := $sql$'semana_maior', (
          select jsonb_build_object('categoria', c.nome, 'total', sum(t.valor_centavos))
          from public.transacoes t join public.categorias c on c.id = t.categoria_id
          where t.empresa_id = u.empresa_atual_id and t.tipo = 'saida' and t.status <> 'cancelado'
            and t.data between hoje - 6 and hoje and not (t.eh_pagamento_fatura and u.modo_cartao = 'por_compra')
          group by c.nome order by sum(t.valor_centavos) desc, c.nome limit 1
        ),
        'sobra_do_mes', (
          select coalesce(sum(case when t.tipo = 'entrada' then t.valor_centavos else -t.valor_centavos end), 0)
          from public.transacoes t
          where t.empresa_id = u.empresa_atual_id and t.tipo in ('entrada', 'saida', 'investimento') and t.status = 'pago'
            and t.data between inicio_mes and hoje and not (t.eh_pagamento_fatura and u.modo_cartao = 'por_compra')
        ),
        'a_pagar_no_mes', (
          select coalesce(sum(v.valor), 0) from (
            select t.valor_centavos as valor from public.transacoes t
            where t.empresa_id = u.empresa_atual_id and t.tipo = 'saida' and t.status in ('pendente', 'em_revisao', 'aprovado')
              and coalesce(t.vencimento, t.data) < inicio_mes + interval '1 month'
            union all
            select r.valor_centavos from public.recorrencias r
            where r.empresa_id = u.empresa_atual_id and r.ativa and r.tipo = 'saida' and r.proxima_data < inicio_mes + interval '1 month'
          ) v
        ),
        $sql$;
begin
  if (length(def) - length(replace(def, ancora, ''))) <> length(ancora) then raise exception 'dados_avisos mudou: confira esta migração'; end if;
  execute replace(def, ancora, novo || ancora);
end $$;
