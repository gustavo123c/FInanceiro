-- A partir deste dia, os gastos novos que chegam por esta conexão viram lançamento sem esperar a conciliação.
-- Vazio: desligado, tudo espera na Conciliação.
alter table public.conexoes_bancarias add column lancar_desde date;
