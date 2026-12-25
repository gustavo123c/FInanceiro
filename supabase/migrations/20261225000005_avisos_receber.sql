-- O aviso do dia passa a dizer também o que era para ter entrado ontem e continua em aberto.
do $$
declare
  def text := pg_get_functiondef('public.dados_avisos(text)'::regprocedure);
  ancora text := '''limites'', coalesce((';
  novo text := $sql$'receber', coalesce((
          select jsonb_agg(jsonb_build_object('id', t.id, 'descricao', t.descricao, 'pessoa', p.nome, 'valor', t.valor_centavos, 'data', t.vencimento)
                           order by t.valor_centavos desc, t.id)
          from public.transacoes t
          left join public.pessoas p on p.id = t.pessoa_id
          where t.empresa_id = u.empresa_atual_id and t.tipo = 'entrada' and t.vencimento = hoje - 1
            and t.status in ('pendente', 'em_revisao', 'aprovado')
        ), '[]'::jsonb),
        $sql$;
begin
  if (length(def) - length(replace(def, ancora, ''))) <> length(ancora) then raise exception 'dados_avisos mudou: confira esta migração'; end if;
  execute replace(def, ancora, novo || ancora);
end $$;
