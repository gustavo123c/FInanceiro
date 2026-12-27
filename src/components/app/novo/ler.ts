import { lerEntreContas } from "@/lib/financas/entre-contas";
import { lerFrase, type FraseLida } from "@/lib/financas/frase";
import { lerVarias } from "@/lib/financas/varias";
import { categoriaDaLista, sugerirCategoria } from "@/lib/financas/categorias";
import { CATEGORIAS_COMUNS } from "@/lib/financas/categorias-lista";
import type { EstadoLancamento } from "../CamposLancamento";
import type { Compra } from "../VariasCompras";
import type { DadosApp } from "@/lib/tipos-app";

interface Entrada {
  texto: string;
  /** O que a pessoa escolheu à mão, e em quais campos */
  base: EstadoLancamento;
  tocados: ReadonlySet<string>;
  hoje: string;
  dados: DadosApp;
}

/** "Gasto" e "Entrada" são o que sobra de uma frase só com o valor. Sem nome, o lançamento fica com o da categoria. */
const nomeOuNada = (descricao: string) => (descricao === "Gasto" || descricao === "Entrada" ? "" : descricao);

function idCategoria(nome: string | null, dados: DadosApp) {
  const achada = categoriaDaLista(
    nome,
    dados.categorias.filter((c) => !c.arquivada).map((c) => c.nome),
  );
  return dados.categorias.find((c) => !c.arquivada && c.nome === achada)?.id ?? null;
}

/** Junta o que foi escolhido à mão com o que dá para ler do texto. Um campo tocado não volta a ser trocado pela leitura. */
export function lerLancamento({ texto, base, tocados, hoje, dados }: Entrada) {
  // Com o valor digitado no campo dele, o texto é só a descrição ("Parcela 2 de 5" não vira R$ 5).
  const lida = tocados.has("valorCentavos") ? null : lerFrase(texto, base.tipo, hoje, dados.regras);
  // "transferi 200 para poupança": o dinheiro só muda de conta.
  const entreContas = lida && !tocados.has("tipo") ? lerEntreContas(texto, dados.contas, base.contaId) : null;
  const tipo = tocados.has("tipo") ? base.tipo : entreContas ? "transferencia" : (lida?.tipo ?? base.tipo);
  const sugerida = tipo !== "saida" ? null : lida?.tipo === "saida" ? lida.categoria : sugerirCategoria(texto, dados.regras);
  const sugeridaId = idCategoria(sugerida, dados);
  // "corte de cabelo" é Beleza, mas a pessoa não tem essa categoria. Se ela a arquivou, não oferece de novo.
  const categoriaQueFalta =
    !tocados.has("categoriaId") &&
    CATEGORIAS_COMUNS.some((c) => c.nome === sugerida) &&
    !categoriaDaLista(
      sugerida,
      dados.categorias.map((c) => c.nome),
    )
      ? sugerida
      : null;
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
  return { estado, lida, entreContas, sugeridaId, categoriaQueFalta, aVencer };
}

/** "gás 110 e água 20": cada compra vira um lançamento. null = fala de um só. */
export function lerCompras({ texto, base, hoje, dados }: Omit<Entrada, "tocados">): Compra[] | null {
  return (
    lerVarias(texto, base.tipo, hoje, dados.regras)?.map((l: FraseLida) => ({
      estado: {
        ...base,
        tipo: l.tipo,
        valorCentavos: l.valorCentavos,
        descricao: l.descricao,
        data: l.data,
        categoriaId: l.tipo === "saida" ? idCategoria(l.categoria, dados) : null,
        pessoa: l.pessoa ?? "",
        formaPagamento: l.formaPagamento,
        ...(l.vencimento && { vencimento: l.vencimento, status: "pendente" as const }),
      },
      parcelas: l.data ? l.parcelas : 1,
    })) ?? null
  );
}
