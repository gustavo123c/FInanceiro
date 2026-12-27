"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import type { TipoVinculo, Vinculo } from "@/lib/anexos";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { Folha } from "./ui/Folha";
import { ArquivosEscolhidos, EscolherArquivos } from "./app/EscolherArquivos";
import { useApp } from "./app/contexto";

/** Envia documentos direto da página Documentos, ligados a um cadastro ou só à empresa. */
export function EnviarDocumento() {
  const { dados, podeEditar, toast } = useApp();
  const [aberto, setAberto] = useState(false);
  const [alvo, setAlvo] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);
  if (!podeEditar) return null;
  const grupos = [
    { tipo: "conta", rotulo: "Contas", lista: dados.contas },
    { tipo: "pessoa", rotulo: "Clientes e fornecedores", lista: dados.pessoas },
    { tipo: "empreendimento", rotulo: "Empreendimentos", lista: dados.empreendimentos.filter((e) => !e.arquivado) },
    { tipo: "titular", rotulo: "Titulares", lista: dados.titulares.filter((t) => !t.arquivado) },
  ];

  async function enviar() {
    const [tipo, id] = alvo.split("|");
    const vinculo: Vinculo = alvo ? { tipo: tipo as TipoVinculo, id } : null;
    const falharam: File[] = [];
    for (const a of arquivos) {
      setEnviando(a.name);
      const r = await enviarAnexo(a, vinculo);
      if (!r.ok) {
        falharam.push(a);
        toast({ mensagem: `${a.name}: ${r.erro}`, tipo: "erro", duracao: 9000 });
      }
    }
    setEnviando(null);
    setArquivos(falharam);
    const certos = arquivos.length - falharam.length;
    if (certos) toast({ mensagem: certos === 1 ? "Documento enviado" : `${certos} documentos enviados` });
    if (!falharam.length) setAberto(false);
  }

  return (
    <>
      <button type="button" className="btn btn-primario" onClick={() => setAberto(true)}>
        <Upload className="size-4" aria-hidden /> Enviar documento
      </button>
      <Folha aberta={aberto} onFechar={() => !enviando && setAberto(false)} titulo="Enviar documento">
        <div className="space-y-4 px-5 pb-5 md:px-6">
          <label className="block">
            <span className="rotulo">Ligar a</span>
            <select className="campo mt-1" value={alvo} disabled={!!enviando} onChange={(e) => setAlvo(e.target.value)}>
              <option value="">Só à empresa, sem registro</option>
              {grupos
                .filter((g) => g.lista.length)
                .map((g) => (
                  <optgroup key={g.tipo} label={g.rotulo}>
                    {g.lista.map((x) => (
                      <option key={x.id} value={`${g.tipo}|${x.id}`}>
                        {x.nome}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </label>
          <EscolherArquivos onEscolher={(a) => setArquivos((l) => [...l, ...a])} desativado={!!enviando} />
          <ArquivosEscolhidos arquivos={arquivos} onRemover={(i) => setArquivos((l) => l.filter((_, k) => k !== i))} />
          <p className="text-texto-3 text-[12.5px]">Para ligar a um lançamento, abra o lançamento e use a aba Anexos.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secundario" disabled={!!enviando} onClick={() => setAberto(false)}>
              Fechar
            </button>
            <button type="button" className="btn btn-primario" disabled={!arquivos.length || !!enviando} onClick={() => void enviar()}>
              {enviando ? "Enviando…" : "Enviar"}
            </button>
          </div>
        </div>
      </Folha>
    </>
  );
}
