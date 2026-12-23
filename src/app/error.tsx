"use client";

import { TelaErro } from "@/components/TelaErro";

/** Falhou o casco do site (sessão, empresa, menu) ou uma tela fora dele. */
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="px-5">
      <TelaErro error={error} retry={retry} />
    </main>
  );
}
