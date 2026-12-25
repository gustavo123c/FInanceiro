"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { FileSpreadsheet, Repeat, Sparkles } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Atalho } from "@/lib/financas/atalhos";
import { interpretarFala } from "@/lib/financas/fala";
import { BotaoMicrofone, useVoz } from "./Voz";
import type { ComprovanteLido } from "@/lib/financas/comprovante";

/** Lançamento vindo de fora (comprovante compartilhado): abre preenchido para conferir. */
export interface Preenchido {
  lido: ComprovanteLido | null;
  aviso: string | null;
}
import { Folha } from "@/components/ui/Folha";
import { cancelarLancamentos, criarLancamento } from "@/app/acoes-lancamentos";
import { formatarData, hojeISO } from "@/lib/financas/datas";
import { parcelar } from "@/lib/financas/parcelas";
import { sugerirCategoria } from "@/lib/financas/categorias";
import { interpretarTexto } from "@/lib/financas/texto-livre";
import { normalizar } from "@/lib/financas/texto";
import type { TipoMovimento } from "@/lib/financas/tipos";
import { AbasTipo, aoTrocarTipo, CampoValor, CamposLancamento, estadoVazio, paraEnvio, type EstadoLancamento } from "./CamposLancamento";
import { ArquivosEscolhidos, EscolherArquivos } from "./Anexos";
import { useApp } from "./contexto";
import { CamposAgrupadores, CamposFluxo } from "./Fluxo";
import { MAX_POR_VEZ } from "@/lib/anexos";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { adicionarNaFila, ehErroDeRede, semInternet, type DadosFila } from "@/lib/fila-offline";
import { semQueda } from "@/lib/acao-cliente";

export function ModalAdicionar({
  aberta,
  tipoInicial,
  voz: vozAoAbrir,
  preenchido,
  onFechar,
}: {
  aberta: boolean;
  tipoInicial: TipoMovimento;
  voz?: boolean;
  preenchido?: Preenchido;
  onFechar: () => void;
}) {
  const { dados, toast, destacar } = useApp();
  const hoje = hojeISO();
  const [estado, setEstado] = useState<EstadoLancamento>(() => estadoVazio(dados, tipoInicial, hoje));
  const [sugeridaId, setSugeridaId] = useState<string | null>(null);
  const [rapido, setRapido] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [duplicata, setDuplicata] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const ultimoEnvio = useRef<{ conteudo: string; id: string | undefined } | null>(null);
  const [parcelas, setParcelas] = useState(1);
  const podeParcelar = estado.tipo === "saida" && !!estado.data;
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [chave, setChave] = useState(0); // remonta o campo de valor para focar de novo
  const outroRef = useRef(false);
  const [ouvido, setOuvido] = useState<string | null>(null);
  const [avisoFora, setAvisoFora] = useState<string | null>(null);
  const voz = useVoz(aplicarFala, (mensagem) => toast({ mensagem, tipo: "erro" }));

  // Só ao abrir (ou trocar o tipo inicial): os dados mudam a cada salvamento e não devem limpar o formulário.
  const [abertura, setAbertura] = useState({ aberta: false, tipoInicial });
  if (abertura.aberta !== aberta || abertura.tipoInicial !== tipoInicial) {
    setAbertura({ aberta, tipoInicial });
    if (aberta) {
      const vazio = estadoVazio(dados, tipoInicial, hoje);
      const l = preenchido?.lido;
      setEstado(
        l
          ? {
              ...vazio,
              tipo: l.tipo,
              valorCentavos: l.valorCentavos ?? 0,
              data: l.data,
              descricao: l.descricao,
              pessoa: l.pessoa ?? "",
              categoriaId: null,
              categoriaManual: false,
            }
          : vazio,
      );
      setRapido("");
      setArquivos([]);
      setErro(null);
      setDuplicata(null);
      setSugeridaId(null);
      setOuvido(null);
      setAvisoFora(preenchido ? (preenchido.aviso ?? "Veio do comprovante compartilhado. Confira e salve.") : null);
      setChave((k) => k + 1);
    }
  }

  // Aberto pelo atalho "Falar um lançamento": já começa ouvindo.
  const { iniciar: iniciarVoz, parar: pararVoz, suportado: vozSuportada } = voz;
  useEffect(() => {
    if (aberta && vozAoAbrir && vozSuportada) iniciarVoz();
    if (!aberta) pararVoz();
  }, [aberta, vozAoAbrir, vozSuportada, iniciarVoz, pararVoz]);

  function aplicarFala(texto: string) {
    setOuvido(texto);
    const r = interpretarFala(texto, hoje, dados.regras);
    if (!r) return;
    const catId = idCategoria(r.categoria);
    setSugeridaId(catId);
    setErro(null);
    setDuplicata(null);
    setEstado((e) => ({
      ...e,
      tipo: r.tipo,
      valorCentavos: r.valorCentavos ?? e.valorCentavos,
      data: r.espera ? null : r.data,
      descricao: r.descricao,
      categoriaId: catId,
      categoriaManual: false,
      pessoa: r.pessoa ?? "",
      formaPagamento: r.formaPagamento ?? e.formaPagamento,
    }));
    navigator.vibrate?.([8, 40, 8]);
  }

  const idCategoria = (nome: string | null) => (nome ? (dados.categorias.find((c) => normalizar(c.nome) === normalizar(nome))?.id ?? null) : null);

  function mudar(p: Partial<EstadoLancamento>) {
    setErro(null);
    setDuplicata(null);
    setEstado((e) => {
      const novo = { ...e, ...p };
      if (p.descricao !== undefined && !novo.categoriaManual && novo.tipo === "saida") {
        const id = idCategoria(sugerirCategoria(p.descricao, dados.regras));
        novo.categoriaId = id;
        setSugeridaId(id);
      }
      return novo;
    });
  }

  function usarAtalho(a: Atalho) {
    navigator.vibrate?.(8);
    setErro(null);
    setDuplicata(null);
    setSugeridaId(a.categoriaId);
    setEstado((e) => ({
      ...e,
      tipo: a.tipo,
      descricao: a.descricao,
      valorCentavos: a.valorCentavos,
      categoriaId: a.categoriaId,
      categoriaManual: !!a.categoriaId,
    }));
  }
  const atalhos = estado.descricao ? [] : dados.atalhos.filter((a) => a.tipo === estado.tipo).slice(0, 6);

  function aplicarTextoRapido() {
    const r = interpretarTexto(rapido, hoje, dados.regras);
    if (!r) return;
    const catId = idCategoria(r.categoria);
    setSugeridaId(catId);
    setEstado((e) => ({
      ...e,
      tipo: r.tipo,
      valorCentavos: r.valorCentavos ?? e.valorCentavos,
      data: r.data,
      descricao: r.descricao,
      categoriaId: catId,
      categoriaManual: false,
      pessoa: r.pessoa ?? "",
      formaPagamento: r.formaPagamento ?? e.formaPagamento,
    }));
    setRapido("");
  }

  /** Continua mesmo com a janela fechada: o lançamento já está salvo. */
  async function anexar(lista: File[], transacaoId: string) {
    if (!lista.length) return;
    toast({ mensagem: lista.length === 1 ? "Enviando o anexo…" : `Enviando ${lista.length} anexos…` });
    const falhas: string[] = [];
    for (const a of lista) {
      const r = await enviarAnexo(a, { tipo: "transacao", id: transacaoId });
      if (!r.ok) falhas.push(`${a.name}: ${r.erro}`);
    }
    if (falhas.length) toast({ mensagem: `O lançamento foi salvo, mas faltou anexo. ${falhas[0]}`, tipo: "erro", duracao: 12000 });
    else toast({ mensagem: lista.length === 1 ? "Arquivo anexado" : `${lista.length} arquivos anexados` });
  }

  function salvar(confirmarDuplicata = false) {
    if (estado.valorCentavos <= 0) {
      setErro("Digite o valor.");
      return;
    }
    if (estado.tipo === "transferencia" && !estado.contaDestinoId) {
      setErro("Escolha a conta de destino.");
      return;
    }
    const outro = outroRef.current;
    const envio: DadosFila = {
      ...paraEnvio(estado, dados),
      confirmarDuplicata,
      categoriaSugeridaId: sugeridaId,
      ...(podeParcelar && parcelas > 1 && { parcelas }),
      empresaId: dados.empresa.id,
    };
    // Tentar de novo sem mudar nada repete o mesmo código: se o primeiro pedido chegou, o banco não grava outro.
    const conteudo = JSON.stringify(envio);
    if (ultimoEnvio.current?.conteudo !== conteudo) ultimoEnvio.current = { conteudo, id: crypto.randomUUID?.() };
    envio.envioId = ultimoEnvio.current.id;
    const proximo = () => {
      ultimoEnvio.current = null;
      setParcelas(1);
      setArquivos([]);
      if (outro) {
        setEstado((e) => ({ ...estadoVazio(dados, e.tipo, hoje), data: e.data, contaId: e.contaId }));
        setSugeridaId(null);
        setChave((k) => k + 1);
      } else {
        onFechar();
      }
    };
    // Sem internet: guarda no aparelho e envia sozinho quando a conexão voltar.
    const guardar = (talvezEnviado: boolean) => {
      const resumo = `${envio.descricao || envio.pessoa || "Lançamento"} ${formatarBRL(envio.valorCentavos)}`;
      adicionarNaFila(dados.perfil.id, envio, resumo, talvezEnviado, dados.empresa.nome);
      navigator.vibrate?.(10);
      toast({
        mensagem: `Sem internet: “${resumo}” ficou guardado e será enviado quando a conexão voltar.${arquivos.length ? " Os arquivos não: anexe de novo depois." : ""}`,
        duracao: arquivos.length ? 10000 : 6000,
      });
      proximo();
    };
    if (semInternet()) return guardar(false);
    iniciar(async () => {
      let r: Awaited<ReturnType<typeof criarLancamento>>;
      try {
        r = await criarLancamento(envio);
      } catch (e) {
        if (ehErroDeRede(e)) return guardar(true);
        setErro("Não foi possível salvar. Tente de novo.");
        return;
      }
      if (!r.ok) {
        if ("duplicata" in r) setDuplicata(r.duplicata);
        else setErro(r.erro);
        return;
      }
      destacar(r.id);
      toast({
        mensagem: r.mensagem,
        // Mensagens longas (parcelas, gasto fora do normal) ficam mais tempo na tela.
        duracao: r.mensagem.length > 60 ? 8000 : undefined,
        acao: {
          rotulo: "Desfazer",
          executar: async () => {
            const c = await semQueda(() => cancelarLancamentos(r.ids ?? [r.id]));
            if (!c.ok) toast({ mensagem: "Não foi possível desfazer. O lançamento continua salvo.", tipo: "erro" });
          },
        },
      });
      void anexar(arquivos, r.id);
      proximo();
    });
  }

  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Novo lançamento"
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button type="submit" form="form-adicionar" onClick={() => (outroRef.current = true)} disabled={salvando} className="btn btn-secundario">
            Salvar e adicionar outro
          </button>
          <button type="submit" form="form-adicionar" onClick={() => (outroRef.current = false)} disabled={salvando} className="btn btn-primario min-w-24">
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      }
    >
      <form
        id="form-adicionar"
        className="space-y-5 px-5 pt-2 pb-5 md:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <AbasTipo tipo={estado.tipo} onTipo={(tipo) => mudar(aoTrocarTipo(estado.tipo, tipo))} />
        {avisoFora && (
          <p role="status" className="bg-marca-suave rounded-lg px-3 py-2 text-[13px]">
            {avisoFora}
          </p>
        )}
        {atalhos.length > 0 && (
          <div>
            <p className="text-texto-3 mb-1.5 flex items-center gap-1 text-[12px]">
              <Repeat className="size-3.5" aria-hidden /> Repetir um de sempre
            </p>
            <div className="trilho -mx-5 flex gap-1.5 overflow-x-auto px-5 md:-mx-6 md:px-6">
              {atalhos.map((a) => (
                <button
                  key={a.descricao}
                  type="button"
                  onClick={() => usarAtalho(a)}
                  className="toque bg-superficie-2 hover:bg-superficie-3 flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] md:min-h-9"
                >
                  <span className="max-w-[9rem] truncate">{a.descricao}</span>
                  <span className="valor text-texto-3 text-[12px]">{formatarBRL(a.valorCentavos)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <CampoValor key={chave} valor={estado.valorCentavos} onValor={(valorCentavos) => mudar({ valorCentavos })} autoFoco />
        {podeParcelar && <EscolherParcelas parcelas={parcelas} onParcelas={setParcelas} total={estado.valorCentavos} data={estado.data!} />}

        <div className="bg-superficie-2 flex items-center gap-2 rounded-xl px-3">
          <Sparkles className="text-marca size-4 shrink-0" aria-hidden />
          <label htmlFor="texto-rapido" className="sr-only">
            Escrever rápido
          </label>
          <input
            id="texto-rapido"
            value={rapido}
            onChange={(e) => setRapido(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                aplicarTextoRapido();
              }
            }}
            onBlur={() => rapido && aplicarTextoRapido()}
            placeholder={
              voz.ouvindo ? "Fale agora… ex.: gastei 30 no mercado" : voz.suportado ? 'Fale ou escreva: "uber 23,50 ontem"' : 'Ou escreva: "uber 23,50 ontem"'
            }
            className="placeholder:text-texto-3 h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            autoComplete="off"
          />
          {rapido && (
            <button type="button" onClick={aplicarTextoRapido} className="btn btn-sm btn-fantasma text-marca">
              Preencher
            </button>
          )}
          {voz.suportado && !rapido && <BotaoMicrofone ouvindo={voz.ouvindo} onClick={voz.ouvindo ? voz.parar : voz.iniciar} className="-mr-2" />}
        </div>
        {(voz.ouvindo || ouvido) && (
          <p className="text-texto-2 -mt-3 text-[13px]" aria-live="polite">
            {voz.ouvindo ? (voz.parcial ? `“${voz.parcial}”` : "Ouvindo…") : `Ouvi: “${ouvido}”. Confira e salve.`}
          </p>
        )}

        <CamposLancamento estado={estado} mudar={mudar} dados={dados} hoje={hoje} />
        <CamposAgrupadores estado={estado} mudar={mudar} dados={dados} />
        <div className="space-y-2">
          <ArquivosEscolhidos arquivos={arquivos} onRemover={(i) => setArquivos((l) => l.filter((_, n) => n !== i))} />
          {arquivos.length < MAX_POR_VEZ && <EscolherArquivos compacto onEscolher={(novos) => setArquivos((l) => [...l, ...novos].slice(0, MAX_POR_VEZ))} />}
        </div>
        <details className="group">
          <summary className="text-texto-2 hover:text-texto flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium select-none md:min-h-0">
            <span className="transition-transform group-open:rotate-90" aria-hidden>
              ›
            </span>
            Aprovação, responsável e vencimento
            {estado.status !== "pago" && <span className="selo ml-1">{estado.status === "pendente" ? "Pendente" : "Em aberto"}</span>}
          </summary>
          <div className="pt-3">
            <CamposFluxo estado={estado} mudar={mudar} dados={dados} />
          </div>
        </details>

        {erro && (
          <p role="alert" className="text-perigo text-sm">
            {erro}
          </p>
        )}
        {duplicata && (
          <div role="alert" className="bg-alerta-suave flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm">
            <span className="min-w-0 flex-1">{duplicata}</span>
            <button type="button" className="btn btn-sm btn-secundario" onClick={() => salvar(true)}>
              Salvar mesmo assim
            </button>
          </div>
        )}

        <Link href="/adicionar/planilha" onClick={onFechar} className="text-texto-2 hover:text-texto flex min-h-11 items-center gap-2 text-sm md:min-h-0">
          <FileSpreadsheet className="size-4" aria-hidden /> Importar planilha ou extrato (CSV, Excel, OFX)
        </Link>
      </form>
    </Folha>
  );
}

const OPCOES_PARCELAS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24];

/** Compra parcelada: escolhe em quantas vezes; o valor digitado é o total da compra. */
function EscolherParcelas({ parcelas, onParcelas, total, data }: { parcelas: number; onParcelas: (n: number) => void; total: number; data: string }) {
  const lista = parcelar(Math.max(total, 0), parcelas, data);
  return (
    <div>
      <div className="trilho -mx-5 flex gap-1.5 overflow-x-auto px-5 md:-mx-6 md:px-6" role="radiogroup" aria-label="Parcelas">
        {OPCOES_PARCELAS.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={parcelas === n}
            data-ativo={parcelas === n}
            onClick={() => onParcelas(n)}
            className="chip min-h-11 shrink-0 md:min-h-8"
          >
            {n === 1 ? "À vista" : `${n}×`}
          </button>
        ))}
      </div>
      {parcelas > 1 && (
        <p className="text-texto-2 mt-2 text-[13px]" aria-live="polite">
          {total > 0 ? (
            <>
              <span className="valor text-texto">
                {parcelas}× de {formatarBRL(lista.at(-1)!.valorCentavos)}
              </span>
              , uma por mês até {formatarData(lista.at(-1)!.data)}. Digite acima o valor total da compra.
            </>
          ) : (
            "Digite acima o valor total da compra."
          )}
        </p>
      )}
    </div>
  );
}
