// "Compra no débito|IFD*Sushi da Praça": o que o banco escreve antes do nome não diz nada sobre a compra. Puro.
import { capitalizar, normalizar } from "./texto";

export interface NomeNoBanco {
  forma: "compra" | "transferencia";
  /** Quem recebeu, sem o tipo da operação nem o código da maquininha */
  nome: string;
}

const COMPRA =
  /^(?:compra|pagamento)\s+(?:(?:no|na|com|em|de|via)\s+)?(?:cart[aã]o(?:\s+de)?(?:\s+(?:d[eé]bito|cr[eé]dito))?|d[eé]bito|cr[eé]dito)(?:\s+(?:[aà] vista|parcelad[ao]|via nupay|nacional|internacional))*[\s|:–-]+/i;
const TRANSFERENCIA =
  /^(?:transfer[eê]ncia|transf\.?|pix|ted|doc)\s*(?:pix\s*)?[-–]?\s*(?:enviad[ao]|realizad[ao]|recebid[ao])(?:\s+(?:pelo|via|por)\s+pix)?(?:\s+para)?[\s|:–-]+/i;
/** "PAG*", "MP *", "RP3*": a maquininha ou o meio de pagamento. Os que dizem qual é a loja ficam. */
const MAQUININHA = /^([a-z0-9. ]{2,14}?)\s*\*\s*/i;
const LOJAS_NO_CODIGO: Record<string, string> = { ifd: "iFood", ifood: "iFood", htm: "Hotmart", uber: "Uber", "99": "99", "99app": "99", zig: "Zig" };

/** null quando o texto não é de banco: foi a pessoa que escreveu. */
export function nomeNoBanco(descricao: string): NomeNoBanco | null {
  for (const [forma, inicio] of [
    ["compra", COMPRA],
    ["transferencia", TRANSFERENCIA],
  ] as const) {
    if (!inicio.test(descricao)) continue;
    let nome = descricao
      .replace(inicio, "")
      .replace(/^\d{2}\/\d{2}(?:\/\d{2,4})?\s*(?:\d{2}:\d{2})?\s*/, "")
      .trim();
    const codigo = MAQUININHA.exec(nome);
    if (codigo) {
      const loja = LOJAS_NO_CODIGO[normalizar(codigo[1])];
      const resto = nome.slice(codigo[0].length).trim();
      nome = loja ? `${loja} ${resto}`.trim() : resto || codigo[1];
    }
    return normalizar(nome) ? { forma, nome } : null;
  }
  return null;
}

/** O texto que vai para o lançamento: "COXINHA E CIA" vira "Coxinha e Cia". */
export function descricaoLimpa(descricao: string): string {
  const nome = nomeNoBanco(descricao)?.nome;
  if (!nome) return descricao;
  return nome === nome.toUpperCase() ? capitalizar(nome.toLowerCase()) : nome;
}

const EMPRESA = /\b(ltda|me|epp|mei|sa|s a|eireli|cia|comercio|com|servicos|industria|associacao|instituto|igreja|prefeitura|tecnologia|pagamentos|banco)\b/;
/** Palavras da lista de categorias que também são nome ou sobrenome de gente. */
const TAMBEM_NOMES = new Set("leite luz claro peixe barba feira marisa zara bolsa natura prime ramos".split(" "));

/** Palavras do nome para comparar com as conhecidas, e se ele parece o de uma pessoa. */
export function pistasDoNome({ forma, nome }: NomeNoBanco): { texto: string; ignorar: ReadonlySet<string>; pessoa: boolean; cortada: string | null } {
  // "RealBotequim" também vale como "Real Botequim".
  const separado = nome.replace(/([a-zà-ú])([A-ZÀ-Ú])/g, "$1 $2");
  const n = normalizar(nome);
  const texto = separado === nome ? n : `${n} ${normalizar(separado)}`;
  const pessoa = forma === "transferencia" && !EMPRESA.test(texto) && !/\d/.test(n) && n.split(" ").length > 1;
  const ultima = n.split(" ").at(-1)!;
  // O banco corta nomes compridos: "COMERCIO E RESTAURAN".
  return { texto, pessoa, ignorar: pessoa ? TAMBEM_NOMES : new Set(), cortada: forma === "compra" && nome.length >= 17 && ultima.length >= 5 ? ultima : null };
}
