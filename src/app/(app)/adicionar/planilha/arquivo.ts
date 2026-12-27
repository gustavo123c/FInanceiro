// O arquivo escolhido vira linhas e colunas aqui no navegador; do servidor vem só a conferência do que já existe.
import { verificarDuplicatas } from "@/app/acoes-importacao";
import { ehOFX, lerOFX } from "@/lib/financas/ofx";
import { lerCSV, type Celula } from "@/lib/financas/planilha-celulas";
import { lerTexto } from "@/lib/ler-texto";

export const numero = new Intl.NumberFormat("pt-BR");

export interface Arquivo {
  nome: string;
  abas: { nome: string; linhas: Celula[][] }[];
  aba: number;
}

export async function lerArquivo(file: File): Promise<Arquivo["abas"]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith(".xls") && !nome.endsWith(".xlsx")) {
    throw new ErroLegivel("Arquivos .xls antigos não são aceitos. No Excel, use Salvar como → .xlsx ou .csv.");
  }
  if (nome.endsWith(".xlsx") || file.type.includes("spreadsheetml")) {
    const { default: lerExcel } = await import("read-excel-file/universal-single-thread");
    const abas = await lerExcel(await file.arrayBuffer());
    return abas.map((a) => ({ nome: a.sheet, linhas: a.data as Celula[][] }));
  }
  const texto = await lerTexto(file);
  if (nome.endsWith(".ofx") || nome.endsWith(".qfx") || ehOFX(texto)) return [{ nome: file.name, linhas: lerOFX(texto) }];
  return [{ nome: file.name, linhas: lerCSV(texto) }];
}

/** Erro com mensagem escrita para a pessoa; os outros viram um aviso comum. */
export class ErroLegivel extends Error {}

/** Confere em partes: a planilha inteira não cabe em um pedido só. Devolve as posições repetidas, ou null se não deu para conferir. */
export async function conferirRepetidas(itens: { data: string | null; valorCentavos: number; descricao: string }[]): Promise<number[] | null> {
  const repetidas: number[] = [];
  for (let i = 0; i < itens.length; i += 3000) {
    const r = await verificarDuplicatas(itens.slice(i, i + 3000)).catch(() => null);
    if (!r) return null;
    r.forEach((k) => repetidas.push(i + k));
  }
  return repetidas;
}
