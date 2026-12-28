import { ComoFunciona } from "@/components/ui/Dobra";
import { Recolher } from "@/components/ui/Recolher";
import { TrilhoAbas } from "@/components/ui/TrilhoAbas";
import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { exigirUsuario, listarEquipe, semErro } from "@/lib/dados";
import { registroDeAuditoria } from "@/app/acoes-equipe";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Avatar } from "@/components/ui/Equipe";

export const metadata: Metadata = { title: "Histórico de alterações" };

const TABELAS: Record<string, string> = {
  transacoes: "Lançamento",
  categorias: "Categoria",
  contas: "Conta",
  centros_custo: "Centro de custo",
  empreendimentos: "Empreendimento",
  anexos: "Anexo",
  extratos: "Extrato",
  extrato_itens: "Item do extrato",
  pessoas: "Cliente ou fornecedor",
  titulares: "Titular",
  conexoes_bancarias: "Conexão bancária",
  conciliacao_rejeicoes: "Sugestão recusada",
  recorrencias: "Recorrência",
  metas: "Meta",
  membros: "Membro",
  empresas: "Empresa",
};
const ACOES: Record<string, { rotulo: string; tom: string }> = {
  criou: { rotulo: "Criou", tom: "ok" },
  alterou: { rotulo: "Alterou", tom: "info" },
  excluiu: { rotulo: "Excluiu", tom: "alerta" },
};

const quando = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

const POR_PAGINA = 100;
/** Colunas que guardam o código de outro registro, e onde achar o nome dele. */
const REFERENCIAS: Record<string, string> = {
  categoria_id: "categorias",
  conta_id: "contas",
  conta_destino_id: "contas",
  centro_custo_id: "centros_custo",
  empreendimento_id: "empreendimentos",
  pessoa_id: "pessoas",
  titular_id: "titulares",
};

async function Conteudo({ searchParams }: { searchParams: Promise<{ pagina?: string; tipo?: string }> }) {
  const busca = await searchParams;
  const pagina = Math.max(1, Math.trunc(Number(busca.pagina)) || 1);
  const tipo = busca.tipo && busca.tipo in TABELAS ? busca.tipo : undefined;
  const endereco = (p: number, t = tipo) => `/atividade?${new URLSearchParams({ ...(t && { tipo: t }), ...(p > 1 && { pagina: String(p) }) })}`;
  const { supabase, papel, empresa, id } = await exigirUsuario();
  if (papel !== "admin") redirect("/");
  const [achados, equipe] = await Promise.all([registroDeAuditoria({ pagina, tabela: tipo }), listarEquipe(supabase, empresa.id, id)]);
  const eventos = achados.slice(0, POR_PAGINA);

  // Troca os códigos por nomes só dos registros citados nesta página.
  const citados = new Map<string, Set<string>>();
  for (const m of eventos.flatMap((e) => e.mudancas)) {
    const tabela = REFERENCIAS[m.coluna];
    if (!tabela) continue;
    const s = citados.get(tabela) ?? new Set<string>();
    for (const v of [m.de, m.para]) if (v) s.add(v);
    citados.set(tabela, s);
  }
  const nomes = new Map<string, string>();
  await Promise.all(
    [...citados].map(async ([tabela, ids]) => {
      const { data } = semErro(
        await supabase
          .from(tabela)
          .select("id, nome")
          .in("id", [...ids].slice(0, 200))
          .returns<{ id: string; nome: string }[]>(),
        "nomes do histórico",
      );
      for (const x of data ?? []) nomes.set(x.id, x.nome);
    }),
  );
  const valor = (coluna: string, v: string | null) => {
    if (!v) return "vazio";
    if (coluna === "responsavel_id" || coluna === "usuario_id") return pessoa(v)?.nome ?? "Ex-membro";
    return coluna in REFERENCIAS ? (nomes.get(v) ?? "item removido") : v;
  };
  const pessoa = (uid: string | null) => equipe.find((m) => m.id === uid) ?? null;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div>
        <h1 className="titulo-pagina">Histórico de alterações</h1>
      </div>

      <Recolher resumo={tipo ? TABELAS[tipo] : "Tudo"} aberto={!!tipo}>
        <TrilhoAbas rotulo="Filtrar por tipo" atual={tipo ?? ""} className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
          {[
            undefined,
            "transacoes",
            "contas",
            "titulares",
            "pessoas",
            "categorias",
            "centros_custo",
            "empreendimentos",
            "extratos",
            "extrato_itens",
            "conexoes_bancarias",
            "anexos",
            "membros",
          ].map((t) => (
            <Link
              key={t ?? "tudo"}
              href={endereco(1, t ?? "")}
              className="chip shrink-0"
              data-ativo={t === tipo}
              aria-current={t === tipo ? "page" : undefined}
            >
              {t ? TABELAS[t] : "Tudo"}
            </Link>
          ))}
        </TrilhoAbas>
      </Recolher>

      {eventos.length === 0 ? (
        <div className="solta vazio">
          <span className="vazio-icone">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nada registrado ainda</p>
          <p className="text-texto-2 text-[13px]">As alterações da equipe aparecem aqui assim que acontecerem.</p>
        </div>
      ) : (
        <ul className="solta divide-borda divide-y">
          {eventos.map((e) => {
            const m = pessoa(e.usuarioId);
            const a = ACOES[e.acao] ?? { rotulo: e.acao, tom: "neutro" };
            return (
              <li key={e.id} className="grid gap-x-6 gap-y-1.5 py-3.5 md:grid-cols-[13rem_minmax(0,1fr)]">
                <div className="flex items-center gap-2 text-[13px] md:items-start">
                  <Avatar membro={m} tamanho={20} titulo={m?.nome ?? "Ex-membro ou sistema"} />
                  <span className="min-w-0 truncate md:whitespace-normal">
                    {m?.nome ?? (e.usuarioId ? "Ex-membro" : "Sistema")}
                    <span className="text-texto-3 valor md:block">
                      <span className="md:hidden"> · </span>
                      {quando.format(new Date(e.quando))}
                    </span>
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[15px]">
                    <span className="selo shrink-0" data-tom={a.tom}>
                      <span className="selo-ponto" aria-hidden />
                      {a.rotulo}
                    </span>
                    <span className="min-w-0 truncate font-medium" title={e.resumo}>
                      {e.resumo || (TABELAS[e.tabela] ?? e.tabela)}
                    </span>
                    {e.resumo && <span className="text-texto-3 shrink-0 text-[13px]">{TABELAS[e.tabela] ?? e.tabela}</span>}
                  </p>
                  {e.mudancas.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {e.mudancas.map((m) => (
                        <li key={m.coluna} className="flex flex-wrap items-center gap-x-1.5 text-[13px]">
                          <span className="text-texto-3">{m.campo}:</span>
                          <span className="text-texto-2 min-w-0 break-words line-through decoration-1">{valor(m.coluna, m.de)}</span>
                          <ArrowRight className="text-texto-3 size-3 shrink-0" aria-label="para" />
                          <span className="min-w-0 font-medium break-words">{valor(m.coluna, m.para)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(pagina > 1 || achados.length > POR_PAGINA) && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-3">
          {pagina > 1 ? (
            <Link href={endereco(pagina - 1)} className="btn btn-secundario btn-sm">
              Mais recentes
            </Link>
          ) : (
            <span />
          )}
          {achados.length > POR_PAGINA && (
            <Link href={endereco(pagina + 1)} className="btn btn-secundario btn-sm">
              Mais antigos
            </Link>
          )}
        </nav>
      )}
      <ComoFunciona titulo="Quem pode apagar este registro">
        Ninguém, nem administradores. Cada criação, alteração e exclusão em {empresa.nome} é gravada pelo próprio banco de dados.
      </ComoFunciona>
    </div>
  );
}

export default function Auditoria(props: PageProps<"/atividade">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}
