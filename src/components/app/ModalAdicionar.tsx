"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronRight, FileSpreadsheet } from "lucide-react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import type { Atalho } from "@/lib/financas/atalhos";
import { interpretarFala, numerosPorExtenso } from "@/lib/financas/fala";
import { BotaoMicrofone, useVoz } from "./Voz";
import { lerComprovante, type ComprovanteLido } from "@/lib/financas/comprovante";

/** Lançamento vindo de fora (comprovante compartilhado): abre preenchido para conferir. */
export interface Preenchido {
  lido: ComprovanteLido | null;
  aviso: string | null;
}
import { Folha } from "@/components/ui/Folha";
import { cancelarLancamentos, criarLancamento } from "@/app/acoes-lancamentos";
import { hojeISO } from "@/lib/financas/datas";
import { lerEntreContas } from "@/lib/financas/entre-contas";
import { lerFrase, type FraseLida } from "@/lib/financas/frase";
import { lerVarias } from "@/lib/financas/varias";
import { categoriaDaLista, sugerirCategoria } from "@/lib/financas/categorias";
import { normalizar } from "@/lib/financas/texto";
import type { TipoMovimento } from "@/lib/financas/tipos";
import { AbasTipo, aoTrocarTipo, CampoValor, estadoVazio, paraEnvio, type EstadoLancamento } from "./CamposLancamento";
import { ArquivosEscolhidos, EscolherArquivos } from "./Anexos";
import { useApp } from "./contexto";
import { CamposAgrupadores, CamposFluxo } from "./Fluxo";
import { FraseLancamento } from "./FraseLancamento";
import { useSalvarVarias, VariasCompras, type Compra } from "./VariasCompras";
import { MAX_POR_VEZ } from "@/lib/anexos";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { adicionarNaFila, ehErroDeRede, semInternet, type DadosFila } from "@/lib/fila-offline";
import { semQueda, telaAntiga } from "@/lib/acao-cliente";

const EXEMPLOS: Record<TipoMovimento, string> = {
  saida: "uber 24,50 ontem",
  entrada: "recebi 500 da Ana",
  transferencia: "reserva do mês 300",
  investimento: "tesouro 200",
};

/** "Gasto" e "Entrada" são o que sobra de uma frase só com o valor. Sem nome, o lançamento fica com o da categoria. */
const nomeOuNada = (descricao: string) => (descricao === "Gasto" || descricao === "Entrada" ? "" : descricao);

export function ModalAdicionar({
  aberta,
  tipoInicial,
  voz: vozAoAbrir,
  textoInicial,
  preenchido,
  onFechar,
}: {
  aberta: boolean;
  tipoInicial: TipoMovimento;
  voz?: boolean;
  /** Frase que já veio escrita da busca ("uber 24,50 ontem") */
  textoInicial?: string;
  preenchido?: Preenchido;
  onFechar: () => void;
}) {
  const { dados, toast, destacar } = useApp();
  const hoje = hojeISO();
  // O que a pessoa escolheu à mão fica em `base`; o resto é lido do texto a cada tecla.
  // Um campo tocado não volta a ser trocado pela leitura.
  const [base, setBase] = useState<EstadoLancamento>(() => estadoVazio(dados, tipoInicial, hoje));
  const [tocados, setTocados] = useState<ReadonlySet<string>>(new Set());
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [duplicata, setDuplicata] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const ultimoEnvio = useRef<{ conteudo: string; id: string | undefined } | null>(null);
  const [parcelasEscolhidas, setParcelasEscolhidas] = useState<number | null>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [chave, setChave] = useState(0); // remonta o campo de texto para focar de novo
  const [umaSo, setUmaSo] = useState(false);
  const salvarVarias = useSalvarVarias();
  const outroRef = useRef(false);
  const valorRef = useRef<HTMLInputElement>(null);
  const [ouvido, setOuvido] = useState<string | null>(null);
  const [avisoFora, setAvisoFora] = useState<string | null>(null);
  const voz = useVoz(aplicarFala, (mensagem) => toast({ mensagem, tipo: "erro" }));

  // Só ao abrir (ou trocar o tipo inicial): os dados mudam a cada salvamento e não devem limpar o formulário.
  const [abertura, setAbertura] = useState({ aberta: false, tipoInicial });
  if (abertura.aberta !== aberta || abertura.tipoInicial !== tipoInicial) {
    setAbertura({ aberta, tipoInicial });
    if (aberta) {
      const l = preenchido?.lido;
      recomecar(estadoVazio(dados, tipoInicial, hoje));
      if (textoInicial) setTexto(textoInicial);
      if (l)
        preencher({
          tipo: l.tipo,
          valorCentavos: l.valorCentavos ?? 0,
          data: l.data,
          descricao: l.descricao,
          pessoa: l.pessoa ?? "",
          ...(l.formaPagamento && { formaPagamento: l.formaPagamento }),
        });
      setArquivos([]);
      setErro(null);
      setDuplicata(null);
      setAvisoFora(preenchido ? (preenchido.aviso ?? "Veio do comprovante compartilhado. Confira e salve.") : null);
    }
  }

  // Aberto pelo atalho "Falar um lançamento": já começa ouvindo.
  const { iniciar: iniciarVoz, parar: pararVoz, suportado: vozSuportada } = voz;
  useEffect(() => {
    if (aberta && vozAoAbrir && vozSuportada) iniciarVoz();
    if (!aberta) pararVoz();
  }, [aberta, vozAoAbrir, vozSuportada, iniciarVoz, pararVoz]);

  const idCategoria = (nome: string | null) => {
    const achada = categoriaDaLista(
      nome,
      dados.categorias.filter((c) => !c.arquivada).map((c) => c.nome),
    );
    return dados.categorias.find((c) => !c.arquivada && c.nome === achada)?.id ?? null;
  };

  // Com o valor digitado no campo dele, o texto é só a descrição ("Parcela 2 de 5" não vira R$ 5).
  const lida = tocados.has("valorCentavos") ? null : lerFrase(texto, base.tipo, hoje, dados.regras);
  // "transferi 200 para poupança": o dinheiro só muda de conta.
  const entreContas = lida && !tocados.has("tipo") ? lerEntreContas(texto, dados.contas, base.contaId) : null;
  const tipo = tocados.has("tipo") ? base.tipo : entreContas ? "transferencia" : (lida?.tipo ?? base.tipo);
  const sugeridaId = tipo === "saida" ? idCategoria(lida?.tipo === "saida" ? lida.categoria : sugerirCategoria(texto, dados.regras)) : null;
  const ler = <C extends keyof EstadoLancamento>(campo: C, valor: EstadoLancamento[C] | null | undefined) =>
    tocados.has(campo) ? base[campo] : (valor ?? base[campo]);
  const estado: EstadoLancamento = {
    ...base,
    tipo,
    valorCentavos: lida?.valorCentavos ?? base.valorCentavos,
    descricao: entreContas ? "" : nomeOuNada(lida ? lida.descricao : texto),
    // null é uma leitura também: "Caio me deve 50" não tem dia certo.
    data: lida && !tocados.has("data") && lida.data !== hoje ? lida.data : base.data,
    // A categoria escolhida para um gasto não serve quando o texto vira uma entrada.
    categoriaId: tipo === base.tipo ? ler("categoriaId", sugeridaId) : sugeridaId,
    pessoa: ler("pessoa", entreContas ? "" : lida?.pessoa),
    contaId: ler("contaId", entreContas?.de),
    contaDestinoId: ler("contaDestinoId", entreContas?.para),
    // "vence dia 28": fica em aberto, e não como pago.
    vencimento: ler("vencimento", lida?.vencimento),
    status: ler("status", lida?.vencimento ? "pendente" : null),
    formaPagamento: ler("formaPagamento", lida?.formaPagamento),
  };
  const aVencer = estado.status !== "pago" && !!estado.vencimento && estado.vencimento === estado.data;
  // "gás 110 e água 20": cada compra vira um lançamento. Se a pessoa já mexeu em algum campo, ela fala de um só.
  const compras: Compra[] | null =
    umaSo || tocados.size || arquivos.length
      ? null
      : (lerVarias(texto, base.tipo, hoje, dados.regras)?.map((l: FraseLida) => ({
          estado: {
            ...base,
            tipo: l.tipo,
            valorCentavos: l.valorCentavos,
            descricao: l.descricao,
            data: l.data,
            categoriaId: l.tipo === "saida" ? idCategoria(l.categoria) : null,
            pessoa: l.pessoa ?? "",
            formaPagamento: l.formaPagamento,
            ...(l.vencimento && { vencimento: l.vencimento, status: "pendente" as const }),
          },
          parcelas: l.data ? l.parcelas : 1,
        })) ?? null);
  const podeParcelar = estado.tipo === "saida" && !!estado.data;
  const parcelas = podeParcelar ? (parcelasEscolhidas ?? lida?.parcelas ?? 1) : 1;

  function recomecar(novo: EstadoLancamento) {
    setBase(novo);
    setTocados(new Set());
    setTexto("");
    setParcelasEscolhidas(null);
    setOuvido(null);
    setAvisoFora(null);
    setUmaSo(false);
    setChave((k) => k + 1);
  }

  /** Lançamento que chega pronto (voz, atalho, comprovante): vale como escolhido à mão. */
  function preencher(p: Partial<EstadoLancamento>) {
    setBase((b) => ({ ...b, categoriaId: null, ...p }));
    setTexto(p.descricao ?? "");
    // Sem valor e sem número no nome, ainda dá para completar no texto: "Ônibus" + " 4,50".
    const semValor = p.valorCentavos === undefined && !/\d/.test(p.descricao ?? "");
    setTocados(new Set([...(semValor ? [] : ["valorCentavos"]), "tipo", ...Object.keys(p).filter((c) => c !== "categoriaId" || p.categoriaId)]));
  }

  function aplicarFala(frase: string) {
    setOuvido(frase);
    const escrita = numerosPorExtenso(frase);
    if (lerVarias(escrita, base.tipo, hoje, dados.regras)) {
      setErro(null);
      setDuplicata(null);
      setTocados(new Set());
      setTexto(escrita);
      navigator.vibrate?.([8, 40, 8]);
      return;
    }
    const r = interpretarFala(frase, hoje, dados.regras);
    if (!r) return;
    setErro(null);
    setDuplicata(null);
    preencher({
      tipo: r.tipo,
      valorCentavos: r.valorCentavos ?? 0,
      data: r.espera ? r.vencimento : r.data,
      descricao: r.descricao,
      pessoa: r.pessoa ?? "",
      ...(r.vencimento && { vencimento: r.vencimento, status: "pendente" as const }),
      ...(r.formaPagamento && { formaPagamento: r.formaPagamento }),
    });
    navigator.vibrate?.([8, 40, 8]);
  }

  function escrever(novo: string) {
    setErro(null);
    setDuplicata(null);
    setTexto(novo);
    if (!novo) setUmaSo(false);
    // Apagou tudo: a leitura recomeça, sem o valor que tinha ficado de antes.
    if (!novo && !tocados.has("valorCentavos")) setBase((b) => ({ ...b, valorCentavos: 0 }));
  }

  /** Texto de comprovante (copiado do print ou do app do banco) preenche tudo; frase curta entra como digitada. */
  function colar(e: React.ClipboardEvent<HTMLInputElement>) {
    const colado = e.clipboardData.getData("text");
    if (!/\n|comprovante|voc[eê] (enviou|recebeu|transferiu)|compra aprovada/i.test(colado.trim()) || !/r\$/i.test(colado)) return;
    const l = lerComprovante(colado, hoje);
    if (!l?.valorCentavos) return;
    e.preventDefault();
    setErro(null);
    setDuplicata(null);
    preencher({
      tipo: l.tipo,
      valorCentavos: l.valorCentavos,
      data: l.data,
      descricao: l.descricao,
      pessoa: l.pessoa ?? "",
      ...(l.formaPagamento && { formaPagamento: l.formaPagamento }),
    });
    setAvisoFora("Lido do texto que você colou. Confira e salve.");
  }

  function mudar(mudanca: Partial<EstadoLancamento>) {
    // Mudou o dia de uma conta a vencer: o vencimento acompanha. Um dia que já chegou é pagamento feito.
    const p =
      aVencer && mudanca.data !== undefined
        ? { ...mudanca, ...(mudanca.data && mudanca.data > hoje ? { vencimento: mudanca.data } : { vencimento: null, status: "pago" as const }) }
        : mudanca;
    setErro(null);
    setDuplicata(null);
    // Corrigiu o valor que veio do texto: ele deixa de ser lido, e o campo passa a mostrar só a descrição.
    // Um número sem centavos pode ser parte do nome ("iPhone 15"), e aí o texto fica como está.
    if (p.valorCentavos !== undefined && lida && /\d[.,]\d{2}(?!\d)|r\$|reais/i.test(texto)) setTexto(lida.descricao);
    setTocados((t) => {
      const n = new Set(t);
      for (const c of Object.keys(p) as (keyof EstadoLancamento)[]) if (p[c] !== estado[c]) n.add(c);
      // Trocar o tipo solta a categoria.
      if (p.tipo && p.tipo !== estado.tipo) n.delete("categoriaId");
      return n;
    });
    setBase((b) => ({ ...b, ...p }));
  }

  function usarAtalho(a: Atalho) {
    navigator.vibrate?.(8);
    setErro(null);
    setDuplicata(null);
    const { valorCentavos, ...resto } = a;
    preencher(valorCentavos === null ? resto : { ...resto, valorCentavos });
    // O foco tem de sair daqui, dentro do toque: é assim que o teclado do iPhone abre.
    if (valorCentavos === null) valorRef.current?.focus();
  }
  // Sem texto, os de sempre; escrevendo, só os que combinam. Com o valor já lido, não há o que completar.
  const termo = normalizar(texto);
  const atalhos =
    estado.valorCentavos || voz.ouvindo || ouvido
      ? []
      : dados.atalhos
          .filter((a) => a.tipo === estado.tipo && (!termo || (normalizar(a.descricao).includes(termo) && normalizar(a.descricao) !== termo)))
          .slice(0, 6);
  const extras = [estado.empreendimentoId, estado.centroCustoId, estado.responsavelId, estado.vencimento, estado.status !== "pago"].filter(Boolean).length;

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

  function salvarTodas(lista: Compra[], confirmarDuplicata: boolean) {
    const outro = outroRef.current;
    iniciar(async () => {
      const r = await salvarVarias(lista, confirmarDuplicata);
      if (r.fim === "duplicata") return setDuplicata(r.aviso);
      if (r.fim === "erro") return setErro(r.erro);
      if (r.fim === "guardado" && r.recarregar) setTimeout(() => window.location.reload(), 1800);
      if (outro) recomecar({ ...estadoVazio(dados, base.tipo, hoje), contaId: base.contaId });
      else onFechar();
    });
  }

  function salvar(confirmarDuplicata = false) {
    setErro(null);
    setDuplicata(null);
    if (compras) return salvarTodas(compras, confirmarDuplicata);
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
      ...(parcelas > 1 && { parcelas }),
      empresaId: dados.empresa.id,
    };
    // Tentar de novo sem mudar nada repete o mesmo código: se o primeiro pedido chegou, o banco não grava outro.
    const conteudo = JSON.stringify(envio);
    if (ultimoEnvio.current?.conteudo !== conteudo) ultimoEnvio.current = { conteudo, id: crypto.randomUUID?.() };
    envio.envioId = ultimoEnvio.current.id;
    const proximo = () => {
      ultimoEnvio.current = null;
      setArquivos([]);
      // O próximo continua no mesmo dia e na mesma conta.
      if (outro)
        recomecar({ ...estadoVazio(dados, estado.tipo, hoje), data: aVencer ? hoje : estado.data, contaId: entreContas ? base.contaId : estado.contaId });
      else onFechar();
    };
    // Sem internet: guarda no aparelho e envia sozinho quando a conexão voltar.
    const guardar = (talvezEnviado: boolean, motivo = "Sem internet") => {
      const resumo = `${envio.descricao || envio.pessoa || "Lançamento"} ${formatarBRL(envio.valorCentavos)}`;
      adicionarNaFila(dados.perfil.id, envio, resumo, talvezEnviado, dados.empresa.nome);
      navigator.vibrate?.(10);
      toast({
        mensagem: `${motivo}: “${resumo}” ficou guardado e será enviado ${motivo === "Sem internet" ? "quando a conexão voltar" : "em instantes"}.${arquivos.length ? " Os arquivos não: anexe de novo depois." : ""}`,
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
        if (telaAntiga(e)) {
          // Guarda e recarrega: na versão nova, a fila envia sozinha.
          guardar(false, "O site foi atualizado");
          setTimeout(() => window.location.reload(), arquivos.length ? 6000 : 1800);
          return;
        }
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
        <>
          {/* Junto dos botões: um aviso no fim do formulário ficava escondido abaixo da dobra. */}
          {erro && (
            <p role="alert" className="text-perigo mb-3 text-sm">
              {erro}
            </p>
          )}
          {duplicata && (
            <div role="alert" className="bg-alerta-suave mb-3 flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm">
              <span className="min-w-0 flex-1">{duplicata}</span>
              <button type="button" className="btn btn-sm btn-secundario" onClick={() => salvar(true)}>
                Salvar mesmo assim
              </button>
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            {/* Fora do envio do formulário: Enter no teclado sempre usa o "Salvar". */}
            <button
              type="button"
              onClick={() => {
                outroRef.current = true;
                salvar();
              }}
              disabled={salvando}
              className="btn btn-secundario"
            >
              Salvar e lançar outro
            </button>
            <button type="submit" form="form-adicionar" disabled={salvando} className="btn btn-primario min-w-24">
              {salvando ? "Salvando…" : compras ? `Salvar os ${compras.length}` : "Salvar"}
            </button>
          </div>
        </>
      }
    >
      <form
        id="form-adicionar"
        className="space-y-5 px-5 pt-2 pb-5 md:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          outroRef.current = false;
          salvar();
        }}
      >
        <AbasTipo tipo={compras ? base.tipo : estado.tipo} onTipo={(tipo) => mudar(aoTrocarTipo(estado.tipo, tipo))} />
        {avisoFora && (
          <p role="status" className="bg-marca-suave rounded-lg px-3 py-2 text-[13px]">
            {avisoFora}
          </p>
        )}
        <div>
          <label htmlFor="texto-lancamento" className="rotulo">
            O que foi?
          </label>
          <div className="border-borda-forte focus-within:border-marca mt-1 flex items-center gap-2 border-b-2">
            <input
              key={chave}
              id="texto-lancamento"
              onPaste={colar}
              autoFocus
              data-foco
              value={texto}
              onChange={(e) => escrever(e.target.value)}
              maxLength={160}
              autoComplete="off"
              enterKeyHint="done"
              aria-describedby="ajuda-lancamento"
              placeholder={voz.ouvindo ? "Fale agora…" : EXEMPLOS[estado.tipo]}
              className="placeholder:text-texto-3 h-12 min-w-0 flex-1 bg-transparent text-[20px] font-medium outline-none"
            />
            {voz.suportado && (!texto || voz.ouvindo) && (
              <BotaoMicrofone ouvindo={voz.ouvindo} onClick={voz.ouvindo ? voz.parar : voz.iniciar} className="-mr-2" />
            )}
          </div>
          {/* Um espaço só, de altura fixa: a janela não pula enquanto a pessoa digita. */}
          <div className="mt-2 flex min-h-11 items-center">
            {atalhos.length > 0 ? (
              <div className="trilho -mx-5 flex gap-2 overflow-x-auto px-5 md:-mx-6 md:px-6" role="group" aria-label="Repetir um de sempre">
                {atalhos.map((a) => (
                  <button key={a.descricao} type="button" onClick={() => usarAtalho(a)} className="chip shrink-0">
                    <span className="max-w-[9rem] truncate">{a.descricao}</span>
                    {a.valorCentavos !== null && <span className="valor text-texto-3">{formatarBRL(a.valorCentavos)}</span>}
                  </button>
                ))}
              </div>
            ) : (
              <p id="ajuda-lancamento" className="text-texto-2 text-[13px]" aria-live="polite">
                {voz.ouvindo
                  ? voz.parcial
                    ? `“${voz.parcial}”`
                    : "Ouvindo…"
                  : ouvido
                    ? `Ouvi: “${ouvido}”. Confira e salve.`
                    : compras
                      ? "Separei uma compra em cada linha."
                      : lida && !entreContas && estado.descricao && estado.descricao !== texto.trim()
                        ? `Fica como “${estado.descricao}”`
                        : !texto && "Escreva junto o valor e o dia, ou cole o texto de um comprovante."}
              </p>
            )}
          </div>
        </div>
        {compras ? (
          <VariasCompras compras={compras} hoje={hoje} onUmaSo={() => setUmaSo(true)} />
        ) : (
          <>
            <CampoValor ref={valorRef} valor={estado.valorCentavos} onValor={(valorCentavos) => mudar({ valorCentavos })} />
            <FraseLancamento
              key={`frase-${chave}`}
              estado={estado}
              mudar={mudar}
              dados={dados}
              hoje={hoje}
              parcelas={{ n: parcelas, mudar: setParcelasEscolhidas }}
              aberta={aVencer}
            />
            <div className="space-y-2">
              <ArquivosEscolhidos arquivos={arquivos} onRemover={(i) => setArquivos((l) => l.filter((_, n) => n !== i))} />
              {arquivos.length < MAX_POR_VEZ && (
                <EscolherArquivos compacto onEscolher={(novos) => setArquivos((l) => [...l, ...novos].slice(0, MAX_POR_VEZ))} />
              )}
            </div>
            <details className="group">
              <summary className="text-texto-2 hover:text-texto flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[14px] font-medium select-none md:min-h-9">
                <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                Mais detalhes
                {extras > 0 && <span className="valor bg-superficie-3 rounded px-1.5 text-[12px]">{extras}</span>}
              </summary>
              <div className="space-y-4 pt-2">
                <CamposAgrupadores estado={estado} mudar={mudar} dados={dados} semCategoria />
                <CamposFluxo estado={estado} mudar={mudar} dados={dados} />
                <Link
                  href="/adicionar/planilha"
                  onClick={onFechar}
                  className="text-texto-2 hover:text-texto flex min-h-11 items-center gap-2 text-sm md:min-h-0"
                >
                  <FileSpreadsheet className="size-4" aria-hidden /> Importar planilha ou extrato (CSV, Excel, OFX)
                </Link>
              </div>
            </details>
          </>
        )}
      </form>
    </Folha>
  );
}
