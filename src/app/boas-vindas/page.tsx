import { Suspense } from "react";
import { redirect } from "next/navigation";
import { exigirUsuario, listarCategorias } from "@/lib/dados";
import { Esqueleto } from "@/components/Esqueleto";
import { Onboarding } from "./Onboarding";

async function Conteudo() {
  const { supabase, perfil } = await exigirUsuario();
  if (perfil.onboarding_ok) redirect("/");
  const categorias = await listarCategorias(supabase);
  return <Onboarding categorias={categorias} />;
}

export default function BoasVindas() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Conteudo />
    </Suspense>
  );
}
