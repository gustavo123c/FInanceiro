-- Empreendimentos (obra, imóvel, projeto): cadastro próprio, separado do centro de custo.
-- Um lançamento pode ter os dois: "Obra Vila Nova" (empreendimento) + "Marketing" (centro de custo).
create table public.empreendimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  nome text not null check (length(trim(nome)) between 1 and 60),
  codigo text check (codigo is null or length(codigo) <= 20),
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nome)
);
create index empreendimentos_usuario on public.empreendimentos (usuario_id);

-- Sempre dentro da mesma empresa (chave composta), como nas outras ligações.
alter table public.transacoes
  add column empreendimento_id uuid,
  add constraint transacoes_empreendimento_fk foreign key (empresa_id, empreendimento_id)
    references public.empreendimentos (empresa_id, id) on delete set null (empreendimento_id);
create index transacoes_empresa_empreendimento on public.transacoes (empresa_id, empreendimento_id) where empreendimento_id is not null;
create index transacoes_empresa_centro on public.transacoes (empresa_id, centro_custo_id) where centro_custo_id is not null;

-- Mesmas regras de acesso das outras tabelas: lê quem é da empresa, altera admin/editor, e a verificação em duas etapas vale aqui também.
alter table public.empreendimentos enable row level security;
revoke all on public.empreendimentos from anon;
create policy "ler da empresa atual" on public.empreendimentos for select to authenticated
  using (empresa_id = (select public.empresa_atual()));
create policy "editar na empresa atual" on public.empreendimentos for all to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
  with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()));
create policy exige_duas_etapas on public.empreendimentos as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());

create trigger auditar after insert or update or delete on public.empreendimentos
  for each row execute function public.registrar_auditoria();
