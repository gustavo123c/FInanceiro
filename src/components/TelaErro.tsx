"use client";

import { useEffect } from "react";
import { CloudOff, RotateCcw } from "lucide-react";

/** O que aparece quando uma tela não carrega (usado pelos arquivos error.tsx). */
export function TelaErro({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const codigo = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <div role="alert" className="card vazio mx-auto my-10 max-w-lg">
      <span className="vazio-icone">
        <CloudOff className="size-5" aria-hidden />
      </span>
      <h1 className="font-medium">Não foi possível carregar esta tela</h1>
      <p className="text-texto-2 max-w-sm text-[13px]">Seus dados continuam guardados. Confira sua internet e tente de novo.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-primario btn-sm" onClick={() => retry()}>
          <RotateCcw className="size-4" aria-hidden /> Tentar de novo
        </button>
        {/* Navegação completa de propósito: recomeça do zero se algo na página ficou quebrado. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn btn-secundario btn-sm">
          Ir para o início
        </a>
      </div>
      {codigo && <p className="text-texto-2 mt-3 text-[12px]">Código do erro: {codigo}</p>}
    </div>
  );
}
