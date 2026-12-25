import { Suspense } from "react";
import type { Metadata } from "next";
import { exigirUsuario, listarCategorias, listarRecorrencias, semErro, transacoesDoPeriodo } from "@/lib/dados";
import { calcularResumo, filtrarPeriodo } from "@/lib/financas/calculos";
import { detectarRecorrencias } from "@/lib/financas/analise";
import { hojeISO } from "@/lib/financas/datas";
import { deslocarMes, limitesDoMes, mesSelecionado, rotuloMes } from "@/lib/financas/periodo";
import { comoTrocarSenha } from "@/lib/senha";
import { AbasAjustes, type Aba } from "@/components/ajustes/Abas";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { SecaoAparencia, SecaoCartao, SecaoConta, SecaoDados, SecaoPerigo } from "@/components/ajustes/Gerais";
import { SecaoCategorias, SecaoContas, SecaoPessoas } from "@/components/ajustes/Listas";
import { SecaoAgrupador, SecaoEmpresa, SecaoEquipe } from "@/components/ajustes/Empresa";
import { SecaoPix } from "@/components/ajustes/Pix";
import { SecaoNotificacoes } from "@/components/ajustes/Notificacoes";
import { SecaoSeguranca } from "@/components/ajustes/Seguranca";
import { SecaoMetas, SecaoRecorrencias, type MetaAjustes } from "@/components/ajustes/Planejamento";

export const metadata: Metadata = { title: "Ajustes" };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/ajustes">["searchParams"] }) {
  const { supabase, perfil } = await exigirUsuario();
  const hoje = hojeISO();
  const sp = await searchParams;
  const mes = mesSelecionado(sp.mes, hoje);
  const { inicio, fim } = limitesDoMes(mes);

  const [categorias, contas, pessoas, recorrencias, metas, historico, usos, fatores, codigos, sessao] = await Promise.all([
    listarCategorias(supabase, true),
    supabase.from("contas").select("id, nome, tipo, dia_vencimento, titular_id, final_conta").eq("arquivada", false).order("criado_em"),
    supabase.from("pessoas").select("id, nome").order("nome"),
    listarRecorrencias(supabase),
    supabase.from("metas").select("id, nome, tipo, categoria_id, valor_centavos, prazo").order("criado_em"),
    transacoesDoPeriodo(supabase, `${deslocarMes(mes, -5)}-01`, fim),
    supabase.from("transacoes").select("categoria_id").not("categoria_id", "is", null).order("criado_em", { ascending: false }).limit(1000),
    supabase.auth.mfa.listFactors(),
    supabase.rpc("tem_codigos_recuperacao"),
    supabase.auth.getClaims(),
  ]);
  for (const x of [contas, pessoas, metas, usos]) semErro(x, "ajustes");
  semErro(fatores, "duas etapas"); // dizer "Desligada" sem saber seria pior do que avisar
  const duasEtapas = (fatores.data?.all ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");

  const contar = async (coluna: "conta_id" | "pessoa_id", id: string) =>
    semErro(await supabase.from("transacoes").select("id", { count: "exact", head: true }).eq(coluna, id), "contagem").count ?? 0;
  const [contasC, pessoasC] = await Promise.all([
    Promise.all(
      (contas.data ?? []).map(async (c) => ({
        id: c.id,
        nome: c.nome,
        tipo: c.tipo,
        diaVencimento: c.dia_vencimento,
        titularId: c.titular_id,
        final: c.final_conta ?? "",
        lancamentos: await contar("conta_id", c.id),
      })),
    ),
    Promise.all((pessoas.data ?? []).map(async (p) => ({ id: p.id, nome: p.nome, lancamentos: await contar("pessoa_id", p.id) }))),
  ]);

  const nUsos = new Map<string, number>();
  (usos.data ?? []).forEach((u) => nUsos.set(u.categoria_id!, (nUsos.get(u.categoria_id!) ?? 0) + 1));
  const doMes = filtrarPeriodo(historico, inicio, fim);
  const r = calcularResumo(doMes, perfil.modo_cartao);
  const nomesCat = new Map(categorias.map((c) => [c.id, c.nome]));
  const metasV: MetaAjustes[] = (metas.data ?? []).map((m) => ({
    id: m.id,
    nome:
      m.nome ??
      (m.tipo === "limite_categoria"
        ? `Limite de ${nomesCat.get(m.categoria_id) ?? "categoria"}`
        : m.tipo === "guardar"
          ? "Guardar por mês"
          : "Investir por mês"),
    tipo: m.tipo,
    valorCentavos: Number(m.valor_centavos),
    prazo: m.prazo,
    atual:
      m.tipo === "limite_categoria"
        ? (r.porCategoria.find((c) => c.categoria === nomesCat.get(m.categoria_id))?.total ?? 0)
        : m.tipo === "investir"
          ? r.investido
          : r.saldo,
  }));
  const detectadas = detectarRecorrencias(
    historico,
    recorrencias.map((x) => x.descricao),
  ).filter((d) => d.tipo !== "entrada" || d.valorCentavos > 0);

  const pedirSenha = comoTrocarSenha(sessao.data?.claims?.amr) === "pedir-atual";
  const abas: Aba[] = [
    {
      id: "aba-empresa",
      rotulo: "Empresa",
      secoes: [
        ["empresa", "Dados da empresa"],
        ["equipe", "Equipe e permissões"],
        ["empreendimentos", "Empreendimentos"],
        ["centros", "Centros de custo"],
      ],
      conteudo: (
        <>
          <SecaoEmpresa />
          <SecaoEquipe />
          <SecaoAgrupador tabela="empreendimentos" />
          <SecaoAgrupador tabela="centros_custo" />
        </>
      ),
    },
    {
      id: "aba-lancamentos",
      rotulo: "Lançamentos",
      secoes: [
        ["categorias", "Categorias"],
        ["contas", "Contas e cartões"],
        ["recorrencias", "Contas fixas"],
        ["metas", "Metas"],
        ["pessoas", "Pessoas"],
        ["cartao", "Cartão de crédito"],
        ["pix", "Pix para cobrar"],
      ],
      conteudo: (
        <>
          <SecaoCategorias categorias={categorias.map((c) => ({ ...c, usos: nUsos.get(c.id) ?? 0 }))} />
          <SecaoContas contas={contasC} />
          <SecaoRecorrencias recorrencias={recorrencias} detectadas={detectadas} />
          <SecaoMetas metas={metasV} rotuloMes={rotuloMes(mes)} />
          <SecaoPessoas pessoas={pessoasC} />
          <SecaoCartao />
          <SecaoPix />
        </>
      ),
    },
    {
      id: "aba-conta",
      rotulo: "Conta e segurança",
      secoes: [
        ["conta", "Minha conta"],
        ["seguranca", "Segurança"],
        ["notificacoes", "Notificações"],
      ],
      conteudo: (
        <>
          <SecaoConta />
          <SecaoSeguranca duasEtapas={duasEtapas} temCodigos={duasEtapas && codigos.data === true} recuperada={sp.recuperada === "1"} />
          <SecaoNotificacoes />
        </>
      ),
    },
    {
      id: "aba-dados",
      rotulo: "Aparência e dados",
      secoes: [
        ["aparencia", "Aparência"],
        ["dados", "Seus dados"],
        ["perigo", "Excluir conta"],
      ],
      conteudo: (
        <>
          <SecaoAparencia />
          <SecaoDados />
          <SecaoPerigo pedirSenha={pedirSenha} />
        </>
      ),
    },
  ];
  return <AbasAjustes abas={abas} />;
}

export default function Ajustes({ searchParams }: PageProps<"/ajustes">) {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}
