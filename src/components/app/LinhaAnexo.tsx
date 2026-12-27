"use client";

import { useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Image as IconeImagem, Trash2 } from "lucide-react";
import { excluirAnexo, mudarCategoriaAnexo } from "@/app/acoes-anexos";
import { CATEGORIAS_ANEXO, tamanhoLegivel, type Anexo, type CategoriaAnexo } from "@/lib/anexos";
import { useApp } from "./contexto";

const dia = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
/** Miniatura só de foto leve: a imagem vem inteira, então uma foto grande pesaria no celular. */
const temMiniatura = (a: Anexo) => ["image/jpeg", "image/png", "image/webp"].includes(a.tipo) && a.tamanho <= 3 * 1024 * 1024;

function Icone({ tipo }: { tipo: string }) {
  const Desenho = tipo.startsWith("image/") ? IconeImagem : /excel|spreadsheet|csv/.test(tipo) ? FileSpreadsheet : FileText;
  return <Desenho className="size-[18px]" aria-hidden />;
}

/** Uma linha de documento: abrir, baixar, trocar o tipo e excluir (pede confirmação na própria linha). */
export function LinhaAnexo({
  anexo: a,
  detalhe,
  onMudar,
  onExcluir,
}: {
  anexo: Anexo;
  detalhe?: React.ReactNode;
  onMudar: (a: Anexo) => void;
  onExcluir: (id: string) => void;
}) {
  const { podeEditar, membro, toast } = useApp();
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  /** A imagem não abriu: fica o ícone, e não a figura quebrada do navegador */
  const [semFoto, setSemFoto] = useState(false);
  const quem = membro(a.usuarioId)?.nome;
  const endereco = `/api/anexos/${a.id}`;

  async function trocar(categoria: CategoriaAnexo) {
    onMudar({ ...a, categoria });
    const r = await mudarCategoriaAnexo(a.id, categoria).catch(() => ({ ok: false as const, erro: "Não foi possível salvar. Tente de novo." }));
    if (!r.ok) {
      onMudar(a);
      toast({ mensagem: r.erro, tipo: "erro" });
    }
  }
  async function excluir() {
    setOcupado(true);
    const r = await excluirAnexo(a.id).catch(() => ({ ok: false as const, erro: "Não foi possível excluir. Tente de novo." }));
    setOcupado(false);
    if (!r.ok) return toast({ mensagem: r.erro, tipo: "erro" });
    toast({ mensagem: "Arquivo excluído" });
    onExcluir(a.id);
  }

  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start gap-3 md:items-center">
        <a
          href={endereco}
          target="_blank"
          rel="noopener"
          tabIndex={-1}
          aria-hidden
          className="bg-superficie-3 text-texto-2 grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg"
        >
          {temMiniatura(a) && !semFoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- arquivo privado, com endereço que vence em 1 minuto
            <img
              src={endereco}
              alt=""
              loading="lazy"
              className="size-full object-cover"
              onError={() => setSemFoto(true)}
              // Se falhou antes de a página ficar pronta, o onError já passou.
              ref={(img) => {
                if (img?.complete && !img.naturalWidth) setSemFoto(true);
              }}
            />
          ) : (
            <Icone tipo={a.tipo} />
          )}
        </a>
        <div className="min-w-0 flex-1">
          <a
            href={endereco}
            target="_blank"
            rel="noopener"
            className="block truncate text-[14px] font-medium hover:underline max-md:-mt-2.5 max-md:-mb-1.5 max-md:pt-2.5 max-md:pb-3"
            title={a.nome}
          >
            {a.nome}
          </a>
          <p className="text-texto-3 truncate text-[12px]">
            {!podeEditar && `${CATEGORIAS_ANEXO[a.categoria]} · `}
            {tamanhoLegivel(a.tamanho)} · {dia.format(new Date(a.criadoEm))}
            {quem && ` · ${quem}`}
          </p>
          {detalhe}
          {podeEditar && (
            <span className="relative -ml-1 inline-flex items-center">
              <select
                className="text-texto-2 hover:text-texto [&>option]:bg-superficie [&>option]:text-texto [field-sizing:content] min-h-11 cursor-pointer appearance-none rounded-md bg-transparent pr-6 pl-1 text-[13px] md:min-h-7"
                aria-label={`Tipo de documento de ${a.nome}`}
                value={a.categoria}
                onChange={(e) => void trocar(e.target.value as CategoriaAnexo)}
              >
                {Object.entries(CATEGORIAS_ANEXO).map(([id, rotulo]) => (
                  <option key={id} value={id}>
                    {rotulo}
                  </option>
                ))}
              </select>
              <ChevronDown className="text-texto-3 pointer-events-none absolute right-1 size-3.5" aria-hidden />
            </span>
          )}
        </div>
        <div className="-mr-2 flex shrink-0 self-start md:mr-0 md:self-center">
          <a href={`${endereco}?baixar=1`} className="btn btn-fantasma btn-icone size-11 md:size-8" aria-label={`Baixar ${a.nome}`} data-dica="Baixar">
            <Download className="size-4" />
          </a>
          {podeEditar && (
            <button
              type="button"
              className="btn btn-fantasma btn-icone hover:text-perigo size-11 md:size-8"
              aria-label={`Excluir ${a.nome}`}
              aria-expanded={confirmando}
              data-dica="Excluir"
              onClick={() => setConfirmando(!confirmando)}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>
      {confirmando && (
        <div role="alert" className="bg-perigo-suave mt-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-[13px]">
          <span className="min-w-40 flex-1">Excluir para sempre? Não dá para desfazer.</span>
          <button type="button" className="btn btn-secundario btn-sm" onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
          <button type="button" className="btn btn-sm bg-perigo text-white hover:opacity-90" disabled={ocupado} onClick={() => void excluir()}>
            {ocupado ? "Excluindo…" : "Excluir"}
          </button>
        </div>
      )}
    </li>
  );
}
