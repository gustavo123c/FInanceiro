"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Recolher } from "@/components/ui/Recolher";
import { nomeAgrupador } from "@/lib/atividade";
import { CAMPOS_RECORTE, NENHUM, lerRecorte, recorteAtivo, type CampoRecorte } from "@/lib/financas/recorte";
import { useApp } from "./contexto";
import { avisarNavegacao } from "./NavegacaoFluida";

/** Filtra a tela por conta, centro de custo etc. O filtro fica no endereço: dá para salvar e mandar o link. */
export function FiltroRecorte({
  className = "",
  campos = CAMPOS_RECORTE,
  recolhido,
}: {
  className?: string;
  campos?: readonly CampoRecorte[];
  /** Mostra só um botão, com o nome do que está filtrado; as escolhas abrem ao tocar. */
  recolhido?: boolean;
}) {
  const { dados } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const caminho = usePathname();
  const recorte = lerRecorte(Object.fromEntries(params), campos);

  function ir(q: URLSearchParams) {
    const alvo = `${caminho}${q.size ? `?${q}` : ""}`;
    avisarNavegacao(alvo);
    router.push(alvo, { scroll: false });
  }
  function mudar(campo: CampoRecorte, valor: string) {
    const q = new URLSearchParams(params.toString());
    if (valor) q.set(campo, valor);
    else q.delete(campo);
    ir(q);
  }

  const porUso = (l: typeof dados.empreendimentos) =>
    [...l].sort((a, b) => Number(a.arquivado) - Number(b.arquivado)).map((x) => ({ id: x.id, nome: nomeAgrupador(x) }));
  const filtros = [
    {
      campo: "titular",
      rotulo: "Titular",
      vazio: "Sem titular",
      opcoes: dados.titulares.map((t) => ({ id: t.id, nome: t.nome })),
    },
    { campo: "empreendimento", rotulo: "Empreendimento", vazio: "Sem empreendimento", opcoes: porUso(dados.empreendimentos) },
    { campo: "centro", rotulo: "Centro de custo", vazio: "Sem centro de custo", opcoes: porUso(dados.centrosCusto) },
    { campo: "conta", rotulo: "Conta", vazio: null, opcoes: dados.contas.length > 1 ? dados.contas.map((c) => ({ id: c.id, nome: c.nome })) : [] },
    { campo: "categoria", rotulo: "Categoria", vazio: "Sem categoria", opcoes: dados.categorias.map((c) => ({ id: c.id, nome: c.nome })) },
  ] as const;
  const ativo = recorteAtivo(recorte);
  const visiveis = campos.map((c) => filtros.find((f) => f.campo === c)!).filter((f) => f.opcoes.length > 0);
  if (!visiveis.length && !ativo) return null;

  const escolhas = (
    <div
      role="group"
      aria-label="Filtrar por"
      className={`nao-imprimir trilho flex items-center gap-2 overflow-x-auto md:flex-wrap md:overflow-visible ${className}`}
    >
      {visiveis.map((f) => (
        <select
          key={f.campo}
          aria-label={f.rotulo}
          className="chip [&>option]:bg-superficie [&>option]:text-texto max-w-56 shrink-0 cursor-pointer truncate"
          data-ativo={!!recorte[f.campo]}
          value={recorte[f.campo] ?? ""}
          onChange={(e) => mudar(f.campo, e.target.value)}
        >
          <option value="">
            {f.rotulo}: {f.campo === "conta" || f.campo === "categoria" ? "todas" : "todos"}
          </option>
          {f.opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
          {f.vazio && <option value={NENHUM}>{f.vazio}</option>}
        </select>
      ))}
      {ativo && (
        <button
          type="button"
          className="text-texto-2 hover:text-texto flex min-h-11 shrink-0 items-center gap-1 px-1 text-[13px] md:min-h-0"
          onClick={() => {
            const q = new URLSearchParams(params.toString());
            campos.forEach((c) => q.delete(c));
            ir(q);
          }}
        >
          <X className="size-3.5" aria-hidden /> Limpar filtro
        </button>
      )}
    </div>
  );
  if (!recolhido) return escolhas;
  const nomes = visiveis.flatMap((f) => {
    const v = recorte[f.campo];
    return v ? [v === NENHUM ? (f.vazio ?? f.rotulo) : (f.opcoes.find((o) => o.id === v)?.nome ?? f.rotulo)] : [];
  });
  return <Recolher resumo={nomes.join(", ") || "Filtrar"}>{escolhas}</Recolher>;
}
