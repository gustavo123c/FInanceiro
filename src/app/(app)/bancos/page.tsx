import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Landmark } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { AvisoSimulado } from "@/components/bancos/AvisoSimulado";
import { NovaConexao, NovaPorCodigo } from "@/components/bancos/Conectar";
import { Conexao } from "@/components/bancos/Conexao";
import type { ConexaoVista } from "@/components/bancos/tipos";
import { HistoricoSincronizacoes } from "@/components/contas/Historico";
import { obterProvedor, provedorAtual } from "@/lib/bancos/indice";
import { ErroProvedor, type ProvedorBancario } from "@/lib/bancos/tipos";
import { exigirUsuario, listarSincronizacoes, type Cliente } from "@/lib/dados";
import { FUSO } from "@/lib/financas/datas";

export const metadata: Metadata = { title: "Bancos" };

const quando = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: FUSO });

type LinhaConexao = {
  id: string;
  provedor: string;
  instituicao: string;
  externo_id: string;
  lancar_desde: string | null;
  sincronizacoes: { terminada_em: string }[];
};

async function carregar(supabase: Cliente, provedor: ProvedorBancario, empresaId: string) {
  const [conexoes, contas, historico, instituicoes] = await Promise.all([
    supabase
      .from("conexoes_bancarias")
      .select("id, provedor, instituicao, externo_id, lancar_desde, sincronizacoes(terminada_em)")
      .eq("situacao", "ativa")
      .order("criado_em")
      .order("terminada_em", { referencedTable: "sincronizacoes", ascending: false })
      .limit(1, { referencedTable: "sincronizacoes" })
      .returns<LinhaConexao[]>(),
    supabase.from("contas").select("id, nome, conexao_id, conta_externa").eq("arquivada", false).order("criado_em"),
    listarSincronizacoes(supabase),
    provedor.instituicoes(),
  ]);
  if (conexoes.error || contas.error) throw new Error("Não foi possível carregar os bancos.");
  const vistas = await Promise.all(
    conexoes.data.map(async (c): Promise<ConexaoVista> => {
      const base = {
        id: c.id,
        instituicao: c.instituicao,
        lancaSozinho: !!c.lancar_desde,
        ultima: c.sincronizacoes[0] ? quando.format(new Date(c.sincronizacoes[0].terminada_em)) : null,
      };
      try {
        const api = obterProvedor(c.provedor, empresaId);
        const [lista, lido] = await Promise.all([api.contas(c.externo_id), api.lidoEm?.(c.externo_id).catch(() => null)]);
        let erro: string | null = null;
        // O banco fora do ar não derruba a página: a conta aparece sem saldo.
        const comSaldo = await Promise.all(
          lista.map(async (x) => ({
            ...x,
            saldo: await api.saldo(c.externo_id, x.id).catch((e) => {
              erro = e instanceof ErroProvedor ? e.message : "Não foi possível falar com o banco.";
              return null;
            }),
            ligada: contas.data.find((k) => k.conexao_id === c.id && k.conta_externa === x.id) ?? null,
          })),
        );
        return {
          ...base,
          lidoEm: lido ? quando.format(new Date(lido)) : null,
          ritmo: api.ritmo ?? null,
          simulado: api.simulado,
          contas: comSaldo.map((x) => ({ ...x, ligada: x.ligada && { id: x.ligada.id, nome: x.ligada.nome } })),
          erro,
        };
      } catch (e) {
        return {
          ...base,
          lidoEm: null,
          ritmo: null,
          simulado: false,
          contas: [],
          erro: e instanceof ErroProvedor ? e.message : "Não foi possível falar com o banco.",
        };
      }
    }),
  );
  return {
    vistas,
    historico,
    simulado: provedor.simulado,
    livres: contas.data.filter((c) => !c.conexao_id).map((c) => ({ id: c.id, nome: c.nome })),
    instituicoes: instituicoes.map((i) => ({ ...i, conectada: conexoes.data.some((c) => c.instituicao === i.nome) })),
  };
}

async function Conteudo() {
  const { supabase, empresa } = await exigirUsuario();
  const provedor = provedorAtual(empresa.id);
  if (!provedor) notFound();
  const { vistas, historico, simulado, livres, instituicoes } = await carregar(supabase, provedor, empresa.id);
  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Bancos</h1>
          <p className="text-texto-2 text-[13px]">Conecte uma instituição, ligue as contas e traga as transações para conciliar.</p>
        </div>
        {provedor.porCodigo ? <NovaPorCodigo /> : <NovaConexao instituicoes={instituicoes} />}
      </div>
      {simulado && <AvisoSimulado />}
      {vistas.length === 0 ? (
        <div className="solta vazio">
          <span className="vazio-icone">
            <Landmark className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nenhuma instituição conectada</p>
          <p className="text-texto-2 text-[13px]">Você também pode enviar o extrato em OFX ou CSV na página de cada conta.</p>
        </div>
      ) : (
        vistas.map((c) => <Conexao key={c.id} c={c} livres={livres} />)
      )}
      <section aria-label="Histórico" className="solta">
        <h2 className="titulo-secao border-borda border-b py-3">Histórico de importações e sincronizações</h2>
        <HistoricoSincronizacoes lista={historico} comConta />
      </section>
    </div>
  );
}

export default function PaginaBancos() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
