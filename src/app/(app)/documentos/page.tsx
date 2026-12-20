import { Suspense } from "react";
import type { Metadata } from "next";
import { Documentos } from "@/components/Documentos";
import { EsqueletoPagina } from "@/components/Esqueleto";
import { MAX_DOCUMENTOS, exigirUsuario, listarDocumentos } from "@/lib/dados";

export const metadata: Metadata = { title: "Documentos" };

async function Conteudo() {
  const { supabase, empresa } = await exigirUsuario();
  const { documentos, usado } = await listarDocumentos(supabase, empresa.id);
  return <Documentos key={empresa.id} documentos={documentos} usado={usado} cortado={documentos.length >= MAX_DOCUMENTOS} />;
}

export default function PaginaDocumentos() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
