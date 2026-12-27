"use client";

import type { Campo, MapaColunas } from "@/lib/financas/planilha-colunas";
import type { Celula } from "@/lib/financas/planilha-celulas";

const CAMPOS: { campo: Campo; rotulo: string }[] = [
  { campo: "data", rotulo: "Data" },
  { campo: "descricao", rotulo: "Descrição" },
  { campo: "valor", rotulo: "Valor" },
  { campo: "entrada", rotulo: "Valor de entrada" },
  { campo: "saida", rotulo: "Valor de saída" },
  { campo: "tipo", rotulo: "Tipo (entrada/saída)" },
  { campo: "categoria", rotulo: "Categoria" },
  { campo: "pessoa", rotulo: "Pessoa" },
  { campo: "forma", rotulo: "Forma de pagamento" },
  { campo: "nota", rotulo: "Observação" },
];

const letraColuna = (i: number): string => (i < 26 ? "" : letraColuna(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

/** Qual coluna da planilha é a data, a descrição, o valor… */
export function ColunasDaPlanilha({
  celulas,
  linhaCabecalho,
  mapa,
  onMudar,
}: {
  celulas: Celula[][];
  linhaCabecalho: number;
  mapa: MapaColunas;
  onMudar: (mapa: MapaColunas) => void;
}) {
  const cabecalho = linhaCabecalho >= 0 ? (celulas[linhaCabecalho] ?? []) : [];
  const largura = Math.max(0, ...celulas.slice(0, 30).map((l) => l.length));
  return (
    <div className="border-borda grid gap-3 border-b pb-4 sm:grid-cols-2 lg:grid-cols-4">
      {CAMPOS.map(({ campo, rotulo }) => (
        <label key={campo} className="space-y-1 text-sm">
          <span className="text-texto-2">{rotulo}</span>
          <select
            className="campo py-2"
            value={mapa[campo] ?? ""}
            onChange={(e) => onMudar({ ...mapa, [campo]: e.target.value === "" ? undefined : Number(e.target.value) })}
          >
            <option value="">— não tem —</option>
            {Array.from({ length: largura }, (_, i) => (
              <option key={i} value={i}>
                Coluna {letraColuna(i)}
                {cabecalho[i] ? `: ${String(cabecalho[i]).slice(0, 24)}` : ""}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
