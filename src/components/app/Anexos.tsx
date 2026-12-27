"use client";

import { useEffect, useState } from "react";
import { Paperclip } from "lucide-react";
import { listarAnexos } from "@/app/acoes-anexos";
import type { Anexo, Vinculo } from "@/lib/anexos";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { Folha } from "@/components/ui/Folha";
import { useApp } from "./contexto";
import { EscolherArquivos } from "./EscolherArquivos";
import { LinhaAnexo } from "./LinhaAnexo";

/** Botão que abre os documentos de um cadastro (conta, titular, cliente, empreendimento). */
export function BotaoDocumentos({ vinculo, nome, comTexto }: { vinculo: NonNullable<Vinculo>; nome: string; comTexto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        className={comTexto ? "btn btn-secundario btn-sm" : "btn btn-fantasma btn-icone size-11 md:size-8"}
        aria-label={`Documentos de ${nome}`}
        data-dica={comTexto ? undefined : "Documentos"}
        onClick={() => setAberto(true)}
      >
        <Paperclip className="size-4" aria-hidden />
        {comTexto && " Documentos"}
      </button>
      <Folha aberta={aberto} onFechar={() => setAberto(false)} titulo={`Documentos: ${nome}`}>
        <div className="px-5 pb-5 md:px-6">{aberto && <AnexosDoRegistro tipo={vinculo.tipo} id={vinculo.id} />}</div>
      </Folha>
    </>
  );
}

/** Documentos de um registro. O envio é na hora: não depende do botão Salvar. */
export function AnexosDoRegistro({ tipo, id, onContagem }: NonNullable<Vinculo> & { onContagem?: (n: number) => void }) {
  const { podeEditar, toast } = useApp();
  const [anexos, setAnexos] = useState<Anexo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [envio, setEnvio] = useState<{ nome: string; parte: number; atual: number; total: number } | null>(null);

  useEffect(() => {
    let vivo = true;
    listarAnexos({ tipo, id })
      .catch(() => ({ ok: false as const, erro: "Não foi possível carregar os anexos. Confira a internet." }))
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setAnexos(r.anexos);
        else setErro(r.erro);
      });
    return () => {
      vivo = false;
    };
  }, [tipo, id]);
  useEffect(() => {
    if (anexos) onContagem?.(anexos.length);
  }, [anexos, onContagem]);

  async function enviarTodos(arquivos: File[]) {
    let certos = 0;
    for (const [i, a] of arquivos.entries()) {
      const passo = { nome: a.name, atual: i + 1, total: arquivos.length };
      setEnvio({ ...passo, parte: 0 });
      const r = await enviarAnexo(a, { tipo, id }, (parte) => setEnvio({ ...passo, parte }));
      if (r.ok) {
        certos++;
        setAnexos((l) => [...(l ?? []), r.anexo]);
      } else toast({ mensagem: `${a.name}: ${r.erro}`, tipo: "erro", duracao: 9000 });
    }
    setEnvio(null);
    if (certos) toast({ mensagem: certos === 1 ? "Arquivo anexado" : `${certos} arquivos anexados` });
  }

  return (
    <div className="space-y-4">
      {podeEditar && <EscolherArquivos onEscolher={(a) => void enviarTodos(a)} desativado={!!envio || anexos === null} />}
      {envio && (
        <div role="status" className="text-[13px]">
          <p className="text-texto-2 flex justify-between gap-3">
            <span className="truncate">Enviando {envio.nome}</span>
            {envio.total > 1 && (
              <span className="valor shrink-0">
                {envio.atual} de {envio.total}
              </span>
            )}
          </p>
          <div className="bg-superficie-3 mt-1.5 h-1.5 overflow-hidden rounded-full">
            <div className="bg-marca h-full rounded-full transition-[width]" style={{ width: `${Math.max(4, Math.round(envio.parte * 100))}%` }} />
          </div>
        </div>
      )}
      {erro ? (
        <p role="alert" className="text-perigo text-sm">
          {erro}
        </p>
      ) : anexos === null ? (
        <div className="space-y-2" aria-busy>
          <span className="esqueleto block h-14" />
          <span className="esqueleto block h-14" />
        </div>
      ) : anexos.length === 0 ? (
        !envio && <p className="text-texto-2 text-center text-[13px]">{podeEditar ? "Nenhum arquivo aqui ainda." : "Nenhum arquivo aqui."}</p>
      ) : (
        <ul className="divide-borda border-borda divide-y rounded-lg border">
          {anexos.map((a) => (
            <LinhaAnexo
              key={a.id}
              anexo={a}
              onMudar={(novo) => setAnexos((l) => l?.map((x) => (x.id === novo.id ? novo : x)) ?? l)}
              onExcluir={(id) => setAnexos((l) => l?.filter((x) => x.id !== id) ?? l)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
