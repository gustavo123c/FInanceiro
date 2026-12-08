-- Importação de planilhas (CSV/Excel) feitas pelo usuário.
alter type public.origem_lancamento add value if not exists 'planilha';

alter table public.importacoes drop constraint if exists importacoes_tipo_check;
alter table public.importacoes add constraint importacoes_tipo_check check (tipo in ('print', 'extrato', 'planilha'));

create index if not exists transacoes_usuario_importacao on public.transacoes (usuario_id, importacao_id);
