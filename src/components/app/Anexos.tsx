"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Image as IconeImagem, Paperclip, Trash2, Upload, X } from "lucide-react";
import { excluirAnexo, listarAnexos, mudarCategoriaAnexo } from "@/app/acoes-anexos";
import { ACEITOS, CATEGORIAS_ANEXO, MAX_POR_VEZ, problemaDoArquivo, tamanhoLegivel, type Anexo, type CategoriaAnexo, type Vinculo } from "@/lib/anexos";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { Folha } from "@/components/ui/Folha";
import { useApp } from "./contexto";

const dia = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
/** Miniatura só de foto leve: a imagem vem inteira, então uma foto grande pesaria no celular. */
const temMiniatura = (a: Anexo) => ["image/jpeg", "image/png", "image/webp"].includes(a.tipo) && a.tamanho <= 3 * 1024 * 1024;

function Icone({ tipo }: { tipo: string }) {
  const Desenho = tipo.startsWith("image/") ? IconeImagem : /excel|spreadsheet|csv/.test(tipo) ? FileSpreadsheet : FileText;
  return <Desenho className="size-[18px]" aria-hidden />;
}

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
            className="block truncate text-[14px] font-medium hover:underline max-md:-mt-2.5 max-md:pt-2.5 max-md:pb-1"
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
                className="text-texto-2 hover:text-texto [&>option]:bg-superficie [&>option]:text-texto [field-sizing:content] min-h-9 cursor-pointer appearance-none rounded-md bg-transparent pr-6 pl-1 text-[13px] md:min-h-7"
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
