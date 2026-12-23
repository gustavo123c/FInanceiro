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
    <div className="mx-auto max-w-[1040px] space-y-5">
      <div>
        <h1 className="titulo-pagina">Histórico de alterações</h1>
        <p className="text-texto-2 text-[13px]">
          Cada criação, alteração e exclusão em {empresa.nome}, gravada pelo banco de dados. Ninguém (nem administradores) consegue apagar este registro.
        </p>
      </div>

      <nav aria-label="Filtrar por tipo" className="flex gap-2 overflow-x-auto pb-1">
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
          <Link key={t ?? "tudo"} href={endereco(1, t ?? "")} className="chip shrink-0" data-ativo={t === tipo} aria-current={t === tipo ? "page" : undefined}>
            {t ? TABELAS[t] : "Tudo"}
          </Link>
        ))}
      </nav>

      {eventos.length === 0 ? (
        <div className="card vazio">
          <span className="vazio-icone">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nada registrado ainda</p>
          <p className="text-texto-2 text-[13px]">As alterações da equipe aparecem aqui assim que acontecerem.</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead>
              <tr className="border-borda text-texto-3 border-b">
                <th className="sobrelinha px-4 py-2.5 font-medium">Quando</th>
                <th className="sobrelinha px-4 py-2.5 font-medium">Quem</th>
                <th className="sobrelinha px-4 py-2.5 font-medium">Ação</th>
                <th className="sobrelinha px-4 py-2.5 font-medium">Registro</th>
                <th className="sobrelinha px-4 py-2.5 font-medium">Antes e depois</th>
              </tr>
            </thead>
            <tbody className="divide-borda divide-y">
              {eventos.map((e) => {
                const m = pessoa(e.usuarioId);
                const a = ACOES[e.acao] ?? { rotulo: e.acao, tom: "neutro" };
                return (
                  <tr key={e.id} className="hover:bg-superficie-2/60">
                    <td className="valor text-texto-2 px-4 py-2.5 text-[12px]">{quando.format(new Date(e.quando))}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <Avatar membro={m} tamanho={20} titulo={m?.nome ?? "Ex-membro ou sistema"} />
                        <span className="truncate">{m?.nome ?? (e.usuarioId ? "Ex-membro" : "Sistema")}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="selo" data-tom={a.tom}>
                        <span className="selo-ponto" aria-hidden />
                        {a.rotulo}
                      </span>
                    </td>
                    <td className="max-w-[260px] px-4 py-2.5">
                      <span className="text-texto-3 block text-[12px]">{TABELAS[e.tabela] ?? e.tabela}</span>
                      <span className="block truncate" title={e.resumo}>
                        {e.resumo || "—"}
                      </span>
                    </td>
                    <td className="max-w-[420px] px-4 py-2.5">
                      {e.mudancas.length === 0 ? (
                        <span className="text-texto-3">—</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {e.mudancas.map((m) => (
                            <li key={m.coluna} className="flex flex-wrap items-center gap-x-1.5 text-[12.5px]">
                              <span className="text-texto-3">{m.campo}:</span>
                              <span className="text-texto-2 line-through decoration-1">{valor(m.coluna, m.de)}</span>
                              <ArrowRight className="text-texto-3 size-3" aria-label="para" />
                              <span className="font-medium">{valor(m.coluna, m.para)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
