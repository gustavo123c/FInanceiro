"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";

/** Escolher ou arrastar a planilha. */
export function EscolherArquivo({ lendo, onEscolher: escolher }: { lendo: boolean; onEscolher: (arquivo: File | undefined) => void }) {
  const [arrastando, setArrastando] = useState(false);
  return (
    <>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          escolher(e.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center transition-colors duration-150 ${arrastando ? "border-marca bg-marca-suave" : "border-borda-forte"}`}
      >
        <Upload className="text-texto-2 size-7" aria-hidden />
        <span className="text-lg font-semibold">{lendo ? "Lendo o arquivo…" : "Escolher arquivo"}</span>
        <span className="text-texto-2 text-sm">ou arraste o arquivo aqui · Excel (.xlsx), CSV ou OFX</span>
        <input
          type="file"
          className="sr-only"
          accept=".xlsx,.csv,.tsv,.txt,.ofx,.qfx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => escolher(e.target.files?.[0])}
          disabled={lendo}
        />
      </label>
      <a href="/modelo-planilha.csv" download className="text-marca flex min-h-11 items-center justify-center gap-2 text-sm font-medium">
        <Download className="size-4" /> Baixar planilha modelo
      </a>
      <p className="text-texto-3 text-center text-xs">A planilha é lida aqui no seu navegador. Só os lançamentos que você confirmar são salvos.</p>
    </>
  );
}
