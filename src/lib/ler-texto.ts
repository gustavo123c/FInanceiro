/** Texto de um arquivo: tenta UTF-8 e, se tiver caracteres quebrados, Windows-1252 (comum em bancos). */
export async function lerTexto(arquivo: Blob): Promise<string> {
  const bytes = await arquivo.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
