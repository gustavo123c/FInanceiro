import { Suspense } from "react";
import { redirect } from "next/navigation";
import { carregarDadosApp } from "@/lib/dados";
import { AppShell } from "@/components/app/AppShell";
import { EsqueletoSite } from "@/components/Esqueleto";

/** Confere login e onboarding e monta o casco do site (header, adicionar, ⌘K, avisos). */
async function Guarda({ children }: { children: React.ReactNode }) {
  const dados = await carregarDadosApp();
  if (!dados.perfil.onboarding_ok) redirect("/boas-vindas");
  return <AppShell dados={dados}>{children}</AppShell>;
}

export default function LayoutApp({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<EsqueletoSite />}>
      <Guarda>{children}</Guarda>
    </Suspense>
  );
}
