-- Paleta de categorias revalidada (dataviz): Moradia, Lazer e Educação ganham tons que se
-- distinguem melhor no tema escuro e para daltonismo. Só muda quem ainda usa a cor padrão antiga.
create or replace function public.cor_padrao_categoria(nome_normalizado text)
returns text language sql immutable set search_path = '' as $$
  select case nome_normalizado
    when 'transporte' then '#338ced'
    when 'combustivel' then '#e76624'
    when 'moradia' then '#12a5bd'
    when 'alimentacao' then '#d28e05'
    when 'lazer' then '#d6409f'
    when 'saude' then '#0aac23'
    when 'assinaturas' then '#9887ef'
    when 'compras' then '#eb6263'
    when 'educacao' then '#5b9cf0'
    when 'transferencia para pessoas' then '#b39cf5'
    when 'cartao de credito' then '#8b93a1'
    else '#6b717c'
  end
$$;

update public.categorias set cor = '#12a5bd' where lower(cor) = '#00a888';
update public.categorias set cor = '#d6409f' where lower(cor) = '#e24d8b';
update public.categorias set cor = '#5b9cf0' where lower(cor) = '#6aabf1';
