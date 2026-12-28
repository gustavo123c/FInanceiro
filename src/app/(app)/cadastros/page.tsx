import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ComoFunciona, Dobra } from "@/components/ui/Dobra";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { SecaoClientesFornecedores, type PessoaCadastro } from "@/components/cadastros/ClientesFornecedores";
import { SecaoTitulares, type TitularCadastro } from "@/components/cadastros/Titulares";
import { exigirComDados, lerPaginado } from "@/lib/dados";

export const metadata: Metadata = { title: "Cadastros" };

const OUTROS = [
  { href: "/ajustes#contas", rotulo: "Contas bancárias" },
  { href: "/ajustes#categorias", rotulo: "Categorias" },
  { href: "/ajustes#centros", rotulo: "Centros de custo" },
  { href: "/ajustes#empreendimentos", rotulo: "Empreendimentos" },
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
      </div>
      <SecaoTitulares titulares={lista} />
      <SecaoClientesFornecedores pessoas={pessoas} />
      <Dobra titulo="Outros cadastros" valor={OUTROS.length}>
        <ul>
          {OUTROS.map(({ href, rotulo }) => (
            <li key={href}>
              <Link href={href} className="linha-toque flex min-h-12 items-center justify-between gap-3 text-[15px]">
                {rotulo}
                <ChevronRight className="text-texto-3 size-4 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Dobra>
      <ComoFunciona titulo="O que acontece ao arquivar">Arquivar tira o cadastro das próximas escolhas, sem mexer no que já foi lançado.</ComoFunciona>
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
