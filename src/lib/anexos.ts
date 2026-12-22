// Regras dos anexos (puro: servidor e navegador). O banco repete os limites: 20 MB por arquivo e 500 MB por empresa.

export const CATEGORIAS_ANEXO = {
  comprovante: "Comprovante",
  nota: "Nota fiscal",
  boleto: "Boleto",
  contrato: "Contrato",
  extrato: "Extrato",
  relatorio: "Relatório",
  outro: "Outro",
} as const;
export type CategoriaAnexo = keyof typeof CATEGORIAS_ANEXO;

export interface Anexo {
  id: string;
  nome: string;
  categoria: CategoriaAnexo;
  tipo: string;
  tamanho: number;
  criadoEm: string;
  usuarioId: string | null;
  transacaoId: string | null;
}

/** Registros que podem ter documentos, com a coluna de cada um na tabela de anexos. */
export const COLUNA_VINCULO = {
  transacao: "transacao_id",
  conta: "conta_id",
  titular: "titular_id",
  pessoa: "pessoa_id",
  empreendimento: "empreendimento_id",
} as const;
export type TipoVinculo = keyof typeof COLUNA_VINCULO;
/** null = documento da empresa, sem registro */
export type Vinculo = { tipo: TipoVinculo; id: string } | null;

export const LIMITE_ARQUIVO = 20 * 1024 * 1024;
export const LIMITE_EMPRESA = 500 * 1024 * 1024;
export const MAX_POR_VEZ = 10;

const TIPOS: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heic",
  xml: "application/xml",
  txt: "text/plain",
  csv: "text/csv",
  // Extrato do banco: guardado como texto, só para baixar.
  ofx: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
/** Valor do atributo "accept" do seletor de arquivos. */
export const ACEITOS = Object.keys(TIPOS)
  .map((e) => `.${e}`)
  .join(",");

/** Extensão e tipo pelo nome do arquivo (o navegador nem sempre informa o tipo certo); null se não for aceito. */
export function tipoDoArquivo(nome: string): { extensao: string; tipo: string } | null {
  const extensao = /\.([a-z0-9]+)$/i.exec(nome.trim())?.[1].toLowerCase() ?? "";
  return Object.hasOwn(TIPOS, extensao) ? { extensao, tipo: TIPOS[extensao] } : null;
}

/** Mensagem para a pessoa quando o arquivo não pode ser enviado; null quando pode. */
export function problemaDoArquivo(a: { name: string; size: number }): string | null {
  if (!tipoDoArquivo(a.name)) return "Tipo de arquivo não aceito. Use PDF, foto, XML, Word, Excel, CSV, OFX ou TXT.";
  if (a.size <= 0) return "O arquivo está vazio.";
  if (a.size > LIMITE_ARQUIVO) return `Arquivo grande demais (${tamanhoLegivel(a.size)}). O limite é 20 MB.`;
  return null;
}

const comeca = (b: Uint8Array, ...assinatura: number[]) => assinatura.every((x, i) => b[i] === x);
const letras = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...b.subarray(de, ate));

/**
 * O começo do arquivo combina com a extensão? O tipo que chega com o envio é só declarado por quem envia.
 * Fotos aceitam qualquer formato de foto (celulares trocam a extensão). Word e Excel antigos aceitam também texto:
 * vários bancos exportam ".xls" que por dentro é uma tabela em texto. Programas são sempre recusados.
 */
export function conteudoConfere(b: Uint8Array, extensao: string): boolean {
  if (!b.length || comeca(b, 0x4d, 0x5a) || comeca(b, 0x7f, 0x45, 0x4c, 0x46)) return false; // .exe e programas de Linux
  const zip = comeca(b, 0x50, 0x4b, 0x03, 0x04);
  // Texto não tem byte zero; a exceção é o UTF-16, que começa com uma marca própria.
  const texto = comeca(b, 0xff, 0xfe) || comeca(b, 0xfe, 0xff) || !b.includes(0);
  switch (extensao) {
    case "pdf":
      return letras(b, 0, 1024).includes("%PDF-");
    case "jpg":
    case "jpeg":
    case "png":
    case "webp":
    case "heic":
    case "heif":
      return (
        comeca(b, 0xff, 0xd8, 0xff) ||
        comeca(b, 0x89, 0x50, 0x4e, 0x47) ||
        (letras(b, 0, 4) === "RIFF" && letras(b, 8, 12) === "WEBP") ||
        letras(b, 4, 8) === "ftyp"
      );
    case "docx":
    case "xlsx":
      return zip;
    case "doc":
    case "xls":
      return zip || comeca(b, 0xd0, 0xcf, 0x11, 0xe0) || texto;
    default:
      return texto;
  }
}

/** Só estes abrem no navegador; os outros são baixados. */
export const abreNoNavegador = (tipo: string) => ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(tipo);

/** Nome sem pastas nem caracteres de controle, com até 150 letras e a extensão preservada. */
export function nomeLimpo(nome: string): string {
  const base = (nome.split(/[\\/]/).pop() ?? "").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();
  if (base.length <= 150) return base;
  const ponto = base.lastIndexOf(".");
  const fim = ponto > 0 ? base.slice(ponto) : "";
  return base.slice(0, 150 - fim.length) + fim;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

/** Palpite do tipo de documento pelo nome; a pessoa pode trocar depois. */
export function categoriaPeloNome(nome: string): CategoriaAnexo {
  const n = nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  if (/\bcontrato|\baditivo|\bdistrato/.test(n)) return "contrato";
  if (/\bextrato| ofx$/.test(n)) return "extrato";
  if (/\brelatorio|\bbalancete/.test(n)) return "relatorio";
  if (/\bboleto|\bfatura/.test(n)) return "boleto";
  if (/\bnota|\bnfs?e?\b|\bdanfe|\bcupom| xml$/.test(n)) return "nota";
  if (/\bcomprovante|\brecibo|\bpix\b|\btransferencia|\bpagamento/.test(n)) return "comprovante";
  return "outro";
}
