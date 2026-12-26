import "server-only";
import { bancosDisponiveis } from "@/lib/bancos/indice";
import { atalhosFrequentes } from "@/lib/financas/atalhos";
import { comNomesDasCategorias, type RegraCategorizacao } from "@/lib/financas/categorias";
import { hojeISO } from "@/lib/financas/datas";
import { iaDisponivel } from "@/lib/ia";
import type { Agrupador, Categoria, Conta, DadosApp, Papel, Pessoa, PixRecebedor, Titular } from "@/lib/tipos-app";
import { ordenarEquipe } from "./cadastros";
import { exigirComDados, semErro } from "./sessao";

/** O que a função dados_do_site devolve (20261225000001_base_rapida.sql). */
interface DadosDoSite {
  categorias: Omit<Categoria, "usos">[];
  pessoas: Pessoa[];
  contas: Conta[];
  regras: RegraCategorizacao[];
  recentes: Parameters<typeof atalhosFrequentes>[0];
  equipe: { id: string; nome: string | null; papel: Papel; cargo: string | null }[];
  empresas: { id: string; nome: string; papel: Papel }[];
  centros: Agrupador[];
  empreendimentos: Agrupador[];
  titulares: Titular[];
  pix: PixRecebedor | null;
  contagens: DadosApp["contagens"];
}

/** Tudo o que o "casco" do site precisa (topo, menu, janela de adicionar, ⌘K), numa ida só ao banco. */
export async function carregarDadosApp(): Promise<DadosApp> {
  const {
    perfil,
    email,
    empresa,
    papel,
    id,
    dados: d,
  } = await exigirComDados(async ({ supabase }) => semErro(await supabase.rpc("dados_do_site", { p_hoje: hojeISO() }), "dados do site").data as DadosDoSite);
  const usos = new Map<string, number>();
  for (const t of d.recentes) if (t.categoria_id) usos.set(t.categoria_id, (usos.get(t.categoria_id) ?? 0) + 1);
  return {
    perfil,
    email,
    empresa,
    papel,
    equipe: ordenarEquipe(d.equipe, id),
    empresas: d.empresas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    centrosCusto: d.centros,
    empreendimentos: d.empreendimentos,
    contagens: d.contagens,
    categorias: d.categorias.map((c) => ({ ...c, usos: usos.get(c.id) ?? 0 })),
    pessoas: d.pessoas,
    contas: d.contas,
    titulares: d.titulares,
    regras: comNomesDasCategorias(
      d.regras,
      d.categorias.filter((c) => !c.arquivada).map((c) => c.nome),
    ),
    atalhos: atalhosFrequentes(d.recentes),
    pix: d.pix,
    bancos: bancosDisponiveis(empresa.id),
    ia: iaDisponivel(),
  };
}
