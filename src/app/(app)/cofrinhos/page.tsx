import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { EsqueletoPagina } from "@/components/Esqueleto";
import "@/components/planejar/planejar.css";
import { Cofrinhos } from "@/components/planejar/Cofrinhos";
import { exigirComDados, listarCofrinhos } from "@/lib/dados";
import { hojeISO } from "@/lib/financas/datas";

export const metadata: Metadata = { title: "Cofrinhos" };

async function Conteudo() {
  await io(); // o relógio só depois daqui
  const { empresa, dados } = await exigirComDados(({ supabase }) => listarCofrinhos(supabase));
  return <Cofrinhos key={empresa.id} cofrinhos={dados} hoje={hojeISO()} />;
}

export default function PaginaCofrinhos() {
  return (
    <Suspense fallback={<EsqueletoPagina />}>
      <Conteudo />
    </Suspense>
  );
}
