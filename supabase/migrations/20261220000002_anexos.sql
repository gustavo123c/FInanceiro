-- Anexos dos lançamentos (contratos, notas, comprovantes).
-- O arquivo fica num bucket privado, em <empresa>/<anexo>.<extensão>; esta tabela guarda os dados dele.
-- "provedor" já prevê o Google Drive: lá o arquivo é achado por externo_id, sem caminho no bucket.
create table public.anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id) on delete cascade,
  usuario_id uuid default auth.uid() references public.usuarios (id) on delete set null,
  transacao_id uuid,
  -- Último lançamento a que pertenceu: se a exclusão dele for desfeita, o anexo volta sozinho.
  transacao_origem uuid,
  nome text not null check (length(trim(nome)) between 1 and 150),
  categoria text not null default 'outro' check (categoria in ('comprovante', 'nota', 'boleto', 'contrato', 'outro')),
  tipo text not null check (length(tipo) <= 120),
  tamanho bigint not null check (tamanho > 0),
  provedor text not null default 'saldo' check (provedor in ('saldo', 'drive')),
  caminho text unique,
  externo_id text,
  criado_em timestamptz not null default now(),
  -- O caminho sempre começa pela pasta da própria empresa.
  constraint anexos_onde_esta check (
    (provedor = 'saldo' and caminho is not null and split_part(caminho, '/', 1) = empresa_id::text)
    or (provedor = 'drive' and externo_id is not null and caminho is null)
  ),
  -- Excluir o lançamento não apaga o documento: ele fica em Documentos, sem lançamento.
  constraint anexos_transacao_fk foreign key (empresa_id, transacao_id)
    references public.transacoes (empresa_id, id) on delete set null (transacao_id)
);
create index anexos_transacao on public.anexos (empresa_id, transacao_id);
create index anexos_empresa_data on public.anexos (empresa_id, criado_em desc);
create index anexos_soltos on public.anexos (transacao_origem) where transacao_id is null;
create index anexos_usuario on public.anexos (usuario_id);

alter table public.anexos enable row level security;
revoke all on public.anexos from anon;
-- Depois de criado, só dá para mudar o nome, o tipo de documento e o lançamento.
revoke update on public.anexos from authenticated;
grant update (nome, categoria, transacao_id) on public.anexos to authenticated;
create policy "ler da empresa atual" on public.anexos for select to authenticated
  using (empresa_id = (select public.empresa_atual()));
create policy "editar na empresa atual" on public.anexos for all to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()))
  with check (empresa_id = (select public.empresa_atual()) and (select public.pode_editar()));
create policy exige_duas_etapas on public.anexos as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());

create trigger auditar after insert or update or delete on public.anexos
  for each row execute function public.registrar_auditoria();

create function public.anexo_lembrar_origem()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.transacao_id is not null then new.transacao_origem := new.transacao_id; end if;
  return new;
end $$;
create trigger lembrar_origem before insert or update on public.anexos
  for each row execute function public.anexo_lembrar_origem();

-- "Desfazer" recria o lançamento com o mesmo id: os anexos voltam para ele.
create function public.anexos_religar()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.anexos set transacao_id = new.id
  where transacao_origem = new.id and transacao_id is null and empresa_id = new.empresa_id;
  return null;
end $$;
create trigger religar_anexos after insert on public.transacoes
  for each row execute function public.anexos_religar();
revoke execute on function public.anexo_lembrar_origem(), public.anexos_religar() from public, anon, authenticated;

-- ============================================================== arquivos (Supabase Storage)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 20971520, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/xml', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);

-- Quem é da empresa dona da pasta lê; admin e editor enviam e apagam.
create function public.acesso_arquivo(p_caminho text, p_editar boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and exists (
    select 1 from public.membros m
    where m.usuario_id = auth.uid()
      and m.empresa_id::text = split_part(p_caminho, '/', 1)
      and (not p_editar or m.papel in ('admin', 'editor'))
  )
$$;

-- Espaço usado pela empresa, em bytes (só para quem é dela). O limite de 500 MB vale também fora do site.
create function public.espaco_anexos(p_empresa uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when public.eh_membro(p_empresa) then coalesce((
    select sum((o.metadata ->> 'size')::bigint) from storage.objects o
    where o.bucket_id = 'anexos' and o.name like p_empresa::text || '/%'
  ), 0)::bigint end
$$;

create function public.pode_enviar_arquivo(p_caminho text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_caminho !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z]{3,4}$' then return false; end if;
  return public.acesso_arquivo(p_caminho, true)
    and public.espaco_anexos(split_part(p_caminho, '/', 1)::uuid) < 524288000;
end $$;

create policy "anexos: ler da empresa" on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and public.acesso_arquivo(name, false));
create policy "anexos: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and public.pode_enviar_arquivo(name));
create policy "anexos: apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and public.acesso_arquivo(name, true));

-- Excluir a conta apaga também os arquivos das empresas que são só dela. O site apaga pela API do Storage,
-- então precisa da lista antes; se a conta não puder ser excluída, para aqui e nada é apagado.
create function public.arquivos_da_minha_conta()
returns setof text language plpgsql stable security definer set search_path = '' as $$
declare eu uuid := auth.uid();
begin
  if eu is null or not public.mfa_ok() then raise exception 'não autorizado' using errcode = '42501'; end if;
  if exists (
    select 1 from public.membros m
    where m.usuario_id = eu and m.papel = 'admin'
      and exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu)
      and not exists (select 1 from public.membros o where o.empresa_id = m.empresa_id and o.usuario_id <> eu and o.papel = 'admin')
  ) then
    raise exception 'Você é o único administrador de uma empresa com outros membros. Passe a administração para alguém antes.'
      using errcode = 'P0001';
  end if;
  return query
    select o.name from storage.objects o
    join public.membros m on m.usuario_id = eu and m.empresa_id::text = split_part(o.name, '/', 1)
    where o.bucket_id = 'anexos'
      and not exists (select 1 from public.membros x where x.empresa_id = m.empresa_id and x.usuario_id <> eu);
end $$;

revoke execute on function public.acesso_arquivo(text, boolean), public.espaco_anexos(uuid), public.pode_enviar_arquivo(text),
  public.arquivos_da_minha_conta() from public, anon;
grant execute on function public.acesso_arquivo(text, boolean), public.espaco_anexos(uuid), public.pode_enviar_arquivo(text),
  public.arquivos_da_minha_conta() to authenticated;
