/** Minúsculas, sem acento, sem pontuação, espaços simples. "Café  da Manhã!" → "cafe da manha" */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "malu" → "Malu", "joão pedro" → "João Pedro" */
export function capitalizar(texto: string): string {
  return texto
    .trim()
    .split(/\s+/)
    .map((p) => (["da", "de", "do", "das", "dos", "e"].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Chave usada para detectar duplicatas: data + valor + descrição normalizada + conta. */
export function chaveDuplicata(m: {
  data: string | null;
  valorCentavos: number;
  descricao: string;
  contaId?: string | null;
}): string {
  return [m.data ?? "sem-data", m.valorCentavos, normalizar(m.descricao), m.contaId ?? ""].join("|");
}
