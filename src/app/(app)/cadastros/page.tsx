import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Building, Landmark, Shapes, Tags } from "lucide-react";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { SecaoClientesFornecedores, type PessoaCadastro } from "@/components/cadastros/ClientesFornecedores";
import { SecaoTitulares, type TitularCadastro } from "@/components/cadastros/Titulares";
import { exigirComDados, lerPaginado } from "@/lib/dados";

export const metadata: Metadata = { title: "Cadastros" };

const OUTROS = [
  { href: "/ajustes#contas", rotulo: "Contas bancárias", Icone: Landmark },
  { href: "/ajustes#categorias", rotulo: "Categorias", Icone: Tags },
  { href: "/ajustes#centros", rotulo: "Centros de custo", Icone: Shapes },
  { href: "/ajustes#empreendimentos", rotulo: "Empreendimentos", Icone: Building },
];

async function Conteudo() {
  const {
    dados: [titulares, contas, pessoas],
  } = await exigirComDados(({ supabase }) =>
    Promise.all([
      supabase.from("titulares").select("id, nome, tipo, documento, arquivado").order("arquivado").order("nome"),
      supabase.from("contas").select("nome, titular_id").eq("arquivada", false).order("nome"),
      lerPaginado<PessoaCadastro>((de, ate) =>
        supabase
          .from("pessoas")
          .select("id, nome, tipo, documento, email, telefone, arquivado:arquivada")
          .order("nome")
          .order("id")
          .range(de, ate)
          .returns<PessoaCadastro[]>(),
      ),
    ]),
  );
  if (titulares.error || contas.error) throw new Error("Não foi possível carregar os cadastros.");
  const lista: TitularCadastro[] = titulares.data.map((t) => ({ ...t, contas: contas.data.filter((c) => c.titular_id === t.id).map((c) => c.nome) }));
  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <div>
        <h1 className="titulo-pagina">Cadastros</h1>
        <p className="text-texto-2 text-[13px]">Arquivar tira o cadastro das próximas escolhas, sem mexer no que já foi lançado.</p>
      </div>
      <nav aria-label="Outros cadastros" className="trilho -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
        {OUTROS.map(({ href, rotulo, Icone }) => (
          <Link key={href} href={href} className="chip shrink-0">
            <Icone className="text-texto-2 size-4 shrink-0" aria-hidden /> {rotulo}
          </Link>
        ))}
      </nav>
      <SecaoTitulares titulares={lista} />
      <SecaoClientesFornecedores pessoas={pessoas} />
    </div>
  );
}

export default function PaginaCadastros() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
