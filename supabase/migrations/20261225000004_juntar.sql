-- Juntar duas categorias ou duas pessoas de uma vez: tudo ou nada. Antes eram várias gravações seguidas, e uma queda no meio
-- deixava parte em cada lado. Os documentos e as regras da pessoa antiga também mudam de dono (antes perdiam a ligação).
-- Rodam com as permissões de quem chama: quem só consulta não acha as linhas para travar e recebe a recusa.

create function public.juntar_categorias(p_origem uuid, p_destino uuid)
returns integer language plpgsql set search_path = '' as $$
declare v_movidas integer;
begin
  perform 1 from public.categorias c where c.id in (p_origem, p_destino) order by c.id for update;
  if p_origem = p_destino or (select count(*) from public.categorias c where c.id in (p_origem, p_destino)) <> 2 or not public.pode_editar() then
    raise exception 'Não encontrei as duas categorias.' using errcode = 'P0001';
  end if;
  update public.transacoes set categoria_id = p_destino where categoria_id = p_origem;
  get diagnostics v_movidas = row_count;
  update public.recorrencias set categoria_id = p_destino where categoria_id = p_origem;
  update public.regras_categorizacao set categoria_id = p_destino where categoria_id = p_origem;
  update public.metas set categoria_id = p_destino where categoria_id = p_origem;
  delete from public.categorias where id = p_origem;
  return v_movidas;
end $$;

-- Só esta coluna: a política da empresa e a chave (empresa_id, pessoa_id) continuam impedindo ligar a pessoa de outra empresa.
grant update (pessoa_id) on public.anexos to authenticated;

create function public.juntar_pessoas(p_origem uuid, p_destino uuid)
returns integer language plpgsql set search_path = '' as $$
declare v_movidas integer;
begin
  perform 1 from public.pessoas p where p.id in (p_origem, p_destino) order by p.id for update;
  if p_origem = p_destino or (select count(*) from public.pessoas p where p.id in (p_origem, p_destino)) <> 2 or not public.pode_editar() then
    raise exception 'Não encontrei as duas pessoas.' using errcode = 'P0001';
  end if;
  update public.transacoes set pessoa_id = p_destino where pessoa_id = p_origem;
  get diagnostics v_movidas = row_count;
  update public.recorrencias set pessoa_id = p_destino where pessoa_id = p_origem;
  update public.regras_categorizacao set pessoa_id = p_destino where pessoa_id = p_origem;
  update public.anexos set pessoa_id = p_destino where pessoa_id = p_origem;
  delete from public.pessoas where id = p_origem;
  return v_movidas;
end $$;

revoke execute on function public.juntar_categorias(uuid, uuid), public.juntar_pessoas(uuid, uuid) from public, anon;
grant execute on function public.juntar_categorias(uuid, uuid), public.juntar_pessoas(uuid, uuid) to authenticated;
