import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { exigirUsuario, listarEquipe } from "@/lib/dados";
import { registroDeAuditoria } from "@/app/acoes-equipe";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { Avatar } from "@/components/ui/Equipe";

export const metadata: Metadata = { title: "Auditoria" };

const TABELAS: Record<string, string> = {
  transacoes: "Lançamento",
  categorias: "Categoria",
  contas: "Conta",
  centros_custo: "Centro de custo",
  empreendimentos: "Empreendimento",
  anexos: "Anexo",
  extratos: "Extrato",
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

async function Conteudo() {
  const { supabase, papel, empresa, id } = await exigirUsuario();
  if (papel !== "admin") redirect("/");
  const [eventos, equipe] = await Promise.all([registroDeAuditoria(200), listarEquipe(supabase, empresa.id, id)]);
  const pessoa = (uid: string | null) => equipe.find((m) => m.id === uid) ?? null;

  return (
    <div className="mx-auto max-w-[1040px] space-y-5">
      <div>
        <h1 className="titulo-pagina">Auditoria</h1>
        <p className="text-texto-2 text-[13px]">
          Cada criação, alteração e exclusão em {empresa.nome}, gravada pelo banco de dados. Ninguém (nem administradores) consegue apagar este registro.
        </p>
      </div>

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
                <th className="sobrelinha px-4 py-2.5 font-medium">Item</th>
                <th className="sobrelinha px-4 py-2.5 font-medium">Detalhe</th>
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
                    <td className="text-texto-2 px-4 py-2.5">{TABELAS[e.tabela] ?? e.tabela}</td>
                    <td className="max-w-[340px] truncate px-4 py-2.5" title={e.resumo}>
                      {e.resumo || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function Auditoria() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
