"use client";

import { useState } from "react";
import { FileText, Search } from "lucide-react";
import { CATEGORIAS_ANEXO, LIMITE_EMPRESA, tamanhoLegivel } from "@/lib/anexos";
import { nomeAgrupador } from "@/lib/atividade";
import { formatarData } from "@/lib/financas/datas";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { normalizar } from "@/lib/financas/texto";
import type { Documento } from "@/lib/tipos-app";
import { LinhaAnexo } from "./app/Anexos";
import { useApp } from "./app/contexto";

const SELECT = "chip [&>option]:bg-superficie [&>option]:text-texto max-w-56 shrink-0 cursor-pointer truncate bg-transparent";
const PAGINA = 50;

/** Todos os arquivos da empresa num lugar só, com busca e o lançamento de cada um. */
export function Documentos({ documentos, usado, cortado }: { documentos: Documento[]; usado: number; cortado: boolean }) {
  const { dados, abrirEdicao } = useApp();
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const [empreendimento, setEmpreendimento] = useState("");
  const [limite, setLimite] = useState(PAGINA);
  // Mudanças feitas aqui aparecem na hora; a lista do servidor chega logo depois.
  const [mudados, setMudados] = useState<Record<string, Documento["categoria"]>>({});
  const [excluidos, setExcluidos] = useState<string[]>([]);

  const termos = normalizar(q).split(" ").filter(Boolean);
  const todos = documentos.filter((d) => !excluidos.includes(d.id)).map((d) => ({ ...d, categoria: mudados[d.id] ?? d.categoria }));
  const filtrados = todos.filter((d) => {
    if (categoria && d.categoria !== categoria) return false;
    if (empreendimento === "solto" ? !!d.transacao : empreendimento && d.transacao?.empreendimentoId !== empreendimento) return false;
    const t = d.transacao;
    const texto = normalizar([d.nome, t?.descricao, t?.pessoa, t?.empreendimento, t?.centroCusto, t?.categoria].filter(Boolean).join(" "));
    return termos.every((p) => texto.includes(p));
  });
  const temSolto = todos.some((d) => !d.transacao);
  const parte = Math.min(100, (usado / LIMITE_EMPRESA) * 100);

  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="titulo-pagina">Documentos</h1>
          <p className="text-texto-2 text-[13px]">Notas, comprovantes e contratos anexados aos lançamentos.</p>
        </div>
        <div className="w-full max-w-52">
          <p className="text-texto-2 valor text-[12px]">{tamanhoLegivel(usado)} de 500 MB</p>
          <div className="bg-superficie-3 mt-1 h-1.5 overflow-hidden rounded-full" aria-hidden>
            <div className={`h-full rounded-full ${parte > 90 ? "bg-perigo" : "bg-marca"}`} style={{ width: `${usado ? Math.max(2, parte) : 0}%` }} />
          </div>
        </div>
      </div>

      {todos.length === 0 ? (
        <div className="card vazio">
          <span className="vazio-icone">
            <FileText className="size-5" aria-hidden />
          </span>
          <p className="font-medium">Nenhum documento ainda</p>
          <p className="text-texto-2 text-[13px]">Abra um lançamento, toque em Anexos e escolha a nota, o comprovante ou o contrato.</p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="relative">
              <Search className="text-texto-3 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setLimite(PAGINA);
                }}
                placeholder="Buscar pelo arquivo, lançamento, pessoa ou empreendimento"
                aria-label="Buscar documentos"
                className="campo h-11 pl-9"
              />
            </div>
            <div role="group" aria-label="Filtrar por" className="trilho flex items-center gap-2 overflow-x-auto">
              <select
                aria-label="Tipo de documento"
                className={SELECT}
                data-ativo={!!categoria}
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                <option value="">Tipo: todos</option>
                {Object.entries(CATEGORIAS_ANEXO).map(([id, rotulo]) => (
                  <option key={id} value={id}>
                    {rotulo}
                  </option>
                ))}
              </select>
              {(dados.empreendimentos.length > 0 || temSolto) && (
                <select
                  aria-label={dados.empreendimentos.length ? "Empreendimento" : "Lançamento"}
                  className={SELECT}
                  data-ativo={!!empreendimento}
                  value={empreendimento}
                  onChange={(e) => setEmpreendimento(e.target.value)}
                >
                  <option value="">{dados.empreendimentos.length ? "Empreendimento: todos" : "Lançamento: todos"}</option>
                  {dados.empreendimentos.map((e) => (
                    <option key={e.id} value={e.id}>
                      {nomeAgrupador(e)}
                    </option>
                  ))}
                  {temSolto && <option value="solto">Lançamento excluído</option>}
                </select>
              )}
              <span className="text-texto-2 ml-auto shrink-0 text-[13px]" aria-live="polite">
                {filtrados.length} {filtrados.length === 1 ? "documento" : "documentos"}
              </span>
            </div>
          </div>
          {filtrados.length === 0 ? (
            <p className="text-texto-2 py-10 text-center text-[14px]">Nenhum documento com esses filtros.</p>
          ) : (
            <ul className="card divide-borda divide-y p-0">
              {filtrados.slice(0, limite).map((d) => (
                <LinhaAnexo
                  key={d.id}
                  anexo={d}
                  onMudar={(novo) => setMudados((m) => ({ ...m, [novo.id]: novo.categoria }))}
                  onExcluir={(id) => setExcluidos((l) => [...l, id])}
                  detalhe={
                    d.transacao ? (
                      <button
                        type="button"
                        onClick={() => abrirEdicao(d.transacao!)}
                        className="text-texto-2 hover:text-texto flex min-h-8 max-w-full items-center text-left text-[12.5px] md:min-h-0"
                      >
                        <span className="truncate underline decoration-dotted underline-offset-2">
                          {d.transacao.descricao} · {formatarBRL(d.transacao.valorCentavos)}
                          {d.transacao.data ? ` · ${formatarData(d.transacao.data)}` : " · na espera"}
                          {d.transacao.empreendimento ? ` · ${d.transacao.empreendimento}` : ""}
                        </span>
                      </button>
                    ) : (
                      <p className="text-texto-3 text-[12.5px]">O lançamento foi excluído; o arquivo continua guardado.</p>
                    )
                  }
                />
              ))}
            </ul>
          )}
          {filtrados.length > limite && (
            <button type="button" className="btn btn-secundario mx-auto flex" onClick={() => setLimite((n) => n + PAGINA)}>
              Mostrar mais
            </button>
          )}
          {cortado && (
            <p className="text-texto-3 text-center text-[12px]">
              Aparecem os {documentos.length} documentos mais novos. Os mais antigos continuam nos lançamentos deles.
            </p>
          )}
        </>
      )}
    </div>
  );
}
