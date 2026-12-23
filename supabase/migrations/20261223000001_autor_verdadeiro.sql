-- Quem grava pelo site é sempre o autor do registro. Antes o banco aceitava o usuario_id que viesse no pedido,
-- e um editor podia registrar um lançamento em nome de outra pessoa (só a auditoria mostrava quem fez).
-- Vale só para quem chama com login (authenticated): as funções do banco e a exclusão de conta, que esvazia o autor
-- dos registros de quem saiu, rodam como dono das tabelas e não passam por aqui.
create function public.autor_verdadeiro()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.usuario_id := case when tg_op = 'INSERT' then auth.uid() else old.usuario_id end;
  end if;
  return new;
end $$;
revoke execute on function public.autor_verdadeiro() from public, anon, authenticated;

-- Fora da lista: membros (só papel e cargo mudam), auditoria (ninguém grava direto),
-- pix_recebedor e inscricoes_push (a regra de acesso já exige que sejam da própria pessoa).
do $$
declare t text;
begin
  foreach t in array array[
    'transacoes', 'recorrencias', 'contas', 'categorias', 'centros_custo', 'empreendimentos', 'pessoas', 'titulares', 'metas',
    'regras_categorizacao', 'anexos', 'importacoes', 'importacao_itens', 'extratos', 'conciliacao_rejeicoes',
    'conexoes_bancarias', 'sincronizacoes'
  ] loop
    execute format('create trigger autor_verdadeiro before insert or update on public.%I
                      for each row execute function public.autor_verdadeiro()', t);
  end loop;
end $$;
