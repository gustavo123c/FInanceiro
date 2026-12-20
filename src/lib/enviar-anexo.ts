import { confirmarAnexo, prepararAnexo } from "@/app/acoes-anexos";
import { problemaDoArquivo, type Anexo, type Vinculo } from "./anexos";

/** XMLHttpRequest em vez de fetch: só ele informa o andamento do envio. */
function enviar(url: string, arquivo: File, tipo: string, andamento?: (parte: number) => void) {
  return new Promise<boolean>((resolver) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", tipo);
    x.upload.onprogress = (e) => e.lengthComputable && andamento?.(e.loaded / e.total);
    x.onload = () => resolver(x.status >= 200 && x.status < 300);
    x.onerror = x.onabort = () => resolver(false);
    // Sem o tipo do arquivo original, para valer o cabeçalho acima.
    x.send(arquivo.slice(0, arquivo.size, tipo));
  });
}

/** Envia um arquivo e liga ao registro. Nunca lança erro: devolve a mensagem para mostrar. */
export async function enviarAnexo(
  arquivo: File,
  vinculo: Vinculo,
  andamento?: (parte: number) => void,
): Promise<{ ok: true; anexo: Anexo } | { ok: false; erro: string }> {
  const problema = problemaDoArquivo(arquivo);
  if (problema) return { ok: false, erro: problema };
  try {
    const p = await prepararAnexo(arquivo.name, arquivo.size);
    if (!p.ok) return p;
    if (!(await enviar(p.url, arquivo, p.tipo, andamento))) return { ok: false, erro: "O envio falhou. Confira a internet e tente de novo." };
    return await confirmarAnexo(p.id, arquivo.name, vinculo);
  } catch {
    return { ok: false, erro: "O envio falhou. Confira a internet e tente de novo." };
  }
}
