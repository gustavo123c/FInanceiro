"use client";

import { useId, useState } from "react";
import { Paperclip, Upload, X } from "lucide-react";
import { ACEITOS, MAX_POR_VEZ, problemaDoArquivo, tamanhoLegivel } from "@/lib/anexos";
import { useApp } from "./contexto";

/** Área para escolher ou soltar arquivos. Só avisa quais foram escolhidos: quem usa decide quando enviar. */
export function EscolherArquivos({ onEscolher, compacto, desativado }: { onEscolher: (arquivos: File[]) => void; compacto?: boolean; desativado?: boolean }) {
  const { toast } = useApp();
  const id = useId();
  const [sobre, setSobre] = useState(false);

  function receber(lista: FileList | null) {
    const todos = [...(lista ?? [])];
    const bons = todos.filter((a) => !problemaDoArquivo(a));
    const ruim = todos.find((a) => problemaDoArquivo(a));
    if (ruim) toast({ mensagem: `${ruim.name}: ${problemaDoArquivo(ruim)}`, tipo: "erro" });
    else if (bons.length > MAX_POR_VEZ) toast({ mensagem: `Só os ${MAX_POR_VEZ} primeiros arquivos foram escolhidos.`, tipo: "erro" });
    if (bons.length) onEscolher(bons.slice(0, MAX_POR_VEZ));
  }

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        if (!desativado) receber(e.dataTransfer.files);
      }}
      className={`border-borda-forte hover:bg-superficie-2 has-[:focus-visible]:ring-marca relative flex cursor-pointer items-center gap-3 rounded-xl border border-dashed has-[:focus-visible]:ring-2 ${
        compacto ? "min-h-11 px-3 py-2" : "flex-col px-4 py-6 text-center"
      } ${sobre ? "bg-marca-suave border-marca" : ""} ${desativado ? "pointer-events-none opacity-60" : ""}`}
    >
      <input
        id={id}
        type="file"
        multiple
        accept={ACEITOS}
        className="sr-only"
        disabled={desativado}
        onChange={(e) => {
          receber(e.target.files);
          e.target.value = ""; // permite escolher o mesmo arquivo de novo
        }}
      />
      {compacto ? <Paperclip className="text-texto-2 size-4 shrink-0" aria-hidden /> : <Upload className="text-texto-2 size-5" aria-hidden />}
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium">{compacto ? "Anexar nota, comprovante ou contrato" : "Escolher arquivos"}</span>
        {!compacto && (
          <span className="text-texto-3 block text-[12px]">
            <span className="hidden md:inline">Ou solte os arquivos aqui. </span>PDF, foto, XML, Word ou Excel, até 20 MB cada.
          </span>
        )}
      </span>
    </label>
  );
}

/** Arquivos escolhidos no "Novo lançamento", enviados só depois de salvar. */
export function ArquivosEscolhidos({ arquivos, onRemover }: { arquivos: File[]; onRemover: (i: number) => void }) {
  if (!arquivos.length) return null;
  return (
    <ul className="space-y-1" aria-label="Arquivos escolhidos">
      {arquivos.map((a, i) => (
        <li key={`${a.name}-${i}`} className="bg-superficie-2 flex items-center gap-2 rounded-lg pl-3 text-[13px]">
          <Paperclip className="text-texto-3 size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{a.name}</span>
          <span className="valor text-texto-3 text-[12px]">{tamanhoLegivel(a.size)}</span>
          <button type="button" className="btn btn-fantasma btn-icone size-11 md:size-8" aria-label={`Tirar ${a.name}`} onClick={() => onRemover(i)}>
            <X className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
