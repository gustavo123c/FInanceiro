"use client";

import { TelaErro } from "@/components/TelaErro";

/** Uma tela falhou: o menu continua funcionando e só o miolo mostra o erro. */
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  return <TelaErro error={error} retry={retry} />;
}
