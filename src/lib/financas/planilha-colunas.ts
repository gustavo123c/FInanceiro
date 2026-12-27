// Qual coluna da planilha é a data, qual é o valor: pelo título ou, sem título, pelo conteúdo.
import { lerData, lerValor, type Celula } from "./planilha-celulas";
import { normalizar } from "./texto";

export type Campo = "data" | "descricao" | "valor" | "entrada" | "saida" | "tipo" | "categoria" | "pessoa" | "forma" | "nota";
export type MapaColunas = Partial<Record<Campo, number>>;

// Nomes de coluna reconhecidos (já normalizados).
const SINONIMOS: Record<Campo, string[]> = {
  data: [
    "data",
    "dia",
    "date",
    "quando",
    "data lancamento",
    "data do lancamento",
    "data da compra",
    "data movimento",
    "data mov",
    "data hora",
    "data e hora",
    "release date",
    "dt",
  ],
  descricao: [
    "descricao",
    "historico",
    "estabelecimento",
    "lancamento",
    "item",
    "titulo",
    "title",
    "nome",
    "detalhe",
    "detalhes",
    "o que",
    "memo",
    "description",
    "origem",
    "destino",
    "origem destino",
    "local",
    "transaction type",
  ],
  valor: ["valor", "quantia", "montante", "amount", "preco", "total", "transaction net amount"],
  entrada: ["entrada", "entradas", "credito", "creditos", "recebido", "recebidos", "receita", "receitas"],
  saida: ["saida", "saidas", "debito", "debitos", "despesa", "despesas", "pago", "gasto", "gastos"],
  tipo: ["tipo", "natureza", "movimento", "tipo de movimento", "entrada saida", "e s", "deb cred", "d c", "debito credito"],
  categoria: ["categoria", "category", "grupo", "classificacao"],
  pessoa: ["pessoa", "contato", "quem", "favorecido", "pagador", "beneficiario"],
  forma: [
    "forma de pagamento",
    "forma pagamento",
    "forma de pgto",
    "forma pgto",
    "forma",
    "meio de pagamento",
    "metodo de pagamento",
    "tipo de pagamento",
    "pagamento",
    "payment method",
  ],
  nota: ["nota", "notas", "observacao", "observacoes", "obs", "comentario", "comentarios", "anotacao", "anotacoes", "notes"],
};

function campoDoCabecalho(texto: string): Campo | null {
  // "Crédito (R$)" e "Valor BRL" são a mesma coluna sem a moeda.
  const n = normalizar(texto).replace(/ (r|rs|brl|em r|em reais)$/, "");
  if (!n) return null;
  for (const campo of Object.keys(SINONIMOS) as Campo[]) {
    if (SINONIMOS[campo].includes(n)) return campo;
  }
  return null;
}

/** Procura a linha de cabeçalho nas primeiras linhas e mapeia as colunas. */
export function detectarColunas(linhas: Celula[][]): { linhaCabecalho: number; mapa: MapaColunas } | null {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const mapa: MapaColunas = {};
    linhas[i].forEach((cel, col) => {
      if (typeof cel !== "string") return;
      const campo = campoDoCabecalho(cel);
      if (campo && mapa[campo] === undefined) mapa[campo] = col;
    });
    const temValor = mapa.valor !== undefined || mapa.entrada !== undefined || mapa.saida !== undefined;
    // Forma de pagamento e nota só acompanham: sozinhas com o valor, não provam que esta é a linha de títulos.
    const principais = Object.keys(mapa).filter((c) => c !== "forma" && c !== "nota").length;
    if (temValor && principais >= 2) return { linhaCabecalho: i, mapa };
  }
  return null;
}

/** Sem cabeçalho: adivinha pelas células (coluna de datas, coluna de números, coluna de textos). */
export function adivinharColunas(linhas: Celula[][], hoje: string): MapaColunas {
  const amostra = linhas.slice(0, 30);
  const largura = Math.max(0, ...amostra.map((l) => l.length));
  const mapa: MapaColunas = {};
  const pontos = (col: number, teste: (c: Celula) => boolean) => amostra.filter((l) => teste(l[col])).length;
  let melhorData = 0,
    melhorValor = 0,
    melhorTexto = 0;
  for (let col = 0; col < largura; col++) {
    const d = pontos(col, (c) => c != null && c !== "" && lerData(c, hoje) !== null);
    const v = pontos(col, (c) => typeof c === "number" || (typeof c === "string" && /\d/.test(c) && lerValor(c) !== null && lerData(c, hoje) === null));
    const t = pontos(col, (c) => typeof c === "string" && /[a-zA-ZÀ-ú]{2}/.test(c));
    if (d > melhorData) {
      melhorData = d;
      mapa.data = col;
    }
    if (v > melhorValor && col !== mapa.data) {
      melhorValor = v;
      mapa.valor = col;
    }
    if (t > melhorTexto) {
      melhorTexto = t;
      mapa.descricao = col;
    }
  }
  return mapa;
}
