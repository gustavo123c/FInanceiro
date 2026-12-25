import { io } from "next/cache";
import { Suspense } from "react";
import type { Metadata } from "next";
import { exigirComDados, listarCategorias, listarRecorrencias, semErro, transacoesDoPeriodo } from "@/lib/dados";
import { calcularResumo, filtrarPeriodo } from "@/lib/financas/calculos";
import { detectarRecorrencias } from "@/lib/financas/analise";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { ENDERECO } from "@/lib/endereco";
import { deslocarMes, limitesDoMes, rotuloMes } from "@/lib/financas/periodo";
import { comoTrocarSenha } from "@/lib/senha";
import { AbasAjustes, type Aba } from "@/components/ajustes/Abas";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { SecaoAparencia, SecaoCartao, SecaoConta, SecaoDados, SecaoPerigo } from "@/components/ajustes/Gerais";
import { SecaoCategorias } from "@/components/ajustes/Categorias";
import { SecaoContas } from "@/components/ajustes/Contas";
import { SecaoPessoas } from "@/components/ajustes/Pessoas";
import { SecaoAgrupador, SecaoEmpresa, SecaoEquipe } from "@/components/ajustes/Empresa";
import { SecaoPix } from "@/components/ajustes/Pix";
import { SecaoNotificacoes } from "@/components/ajustes/Notificacoes";
import { SecaoIntegracoes, type ChaveVista } from "@/components/ajustes/Integracoes";
import { SecaoSeguranca } from "@/components/ajustes/Seguranca";
import { SecaoMetas, type MetaAjustes } from "@/components/ajustes/Metas";
import { SecaoRecorrencias } from "@/components/ajustes/Recorrencias";

export const metadata: Metadata = { title: "Ajustes" };

async function Conteudo({ searchParams }: { searchParams: PageProps<"/ajustes">["searchParams"] }) {
  const sp = await searchParams;
  await io(); // o relógio só vale depois daqui
  const hoje = hojeISO();
  const mes = hoje.slice(0, 7);
  const { inicio, fim } = limitesDoMes(mes);

  // Tudo numa ida só: a sessão e os dados saem juntos.
  const {
    perfil,
    id: eu,
    dados: [categorias, contas, pessoas, recorrencias, metas, historico, usos, cadastros, fatores, codigos, sessao, chaves],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      listarCategorias(supabase, true),
      supabase.from("contas").select("id, nome, tipo, dia_vencimento, titular_id, final_conta").eq("arquivada", false).order("criado_em"),
      supabase.from("pessoas").select("id, nome").order("nome"),
      listarRecorrencias(supabase),
      supabase.from("metas").select("id, nome, tipo, categoria_id, valor_centavos, prazo").order("criado_em"),
      transacoesDoPeriodo(supabase, `${deslocarMes(mes, -5)}-01`, fim),
      supabase.from("transacoes").select("categoria_id").not("categoria_id", "is", null).order("criado_em", { ascending: false }).limit(1000),
      supabase.rpc("usos_dos_cadastros"),
      supabase.auth.mfa.listFactors(),
      supabase.rpc("tem_codigos_recuperacao"),
      supabase.auth.getClaims(),
      supabase
        .from("chaves_api")
        .select("id, nome, inicio, pode_lancar, expira_em, usada_em, criada_por")
        .is("revogada_em", null)
        .order("criada_em", { ascending: false }),
    ]),
  );
  for (const x of [contas, pessoas, metas, usos, cadastros, chaves]) semErro(x, "ajustes");
  semErro(fatores, "duas etapas"); // dizer "Desligada" sem saber seria pior do que avisar
  const duasEtapas = (fatores.data?.all ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");

  const usosDe = cadastros.data as { contas: Record<string, number>; pessoas: Record<string, number> };
  const contasC = (contas.data ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    diaVencimento: c.dia_vencimento,
    titularId: c.titular_id,
    final: c.final_conta ?? "",
    lancamentos: usosDe.contas[c.id] ?? 0,
  }));
  const pessoasC = (pessoas.data ?? []).map((p) => ({ id: p.id, nome: p.nome, lancamentos: usosDe.pessoas[p.id] ?? 0 }));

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
  const dia = (iso: string) => formatarData(hojeISO(new Date(iso)));
  const chavesV: ChaveVista[] = (chaves.data ?? []).map((c) => {
    const vencida = hojeISO(new Date(c.expira_em)) < hoje;
    const usada = c.usada_em && dia(c.usada_em);
    return {
      id: c.id,
      nome: c.nome,
      inicio: c.inicio,
      podeLancar: c.pode_lancar,
      vencida,
      validade: `${vencida ? "venceu em" : "vale até"} ${dia(c.expira_em)}`,
      uso: !usada ? "nunca usada" : usada === formatarData(hoje) ? "usada hoje" : `usada em ${usada}`,
      dono: c.criada_por === eu ? null : "outra pessoa da equipe",
    };
  });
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
          <SecaoSeguranca duasEtapas={duasEtapas} temCodigos={duasEtapas && codigos.data === true} recuperada={sp.recuperada === "1"} pedirSenha={pedirSenha} />
          <SecaoNotificacoes />
        </>
      ),
    },
    {
      id: "aba-integracoes",
      rotulo: "Integrações",
      secoes: [
        ["chaves", "Chaves de acesso"],
        ["como-usar", "Como usar"],
      ],
      conteudo: <SecaoIntegracoes chaves={chavesV} pedirSenha={pedirSenha} site={ENDERECO} />,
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
