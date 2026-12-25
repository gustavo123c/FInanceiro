import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { ehErroDeRede } from "@/lib/fila-offline";

/** A tela aberta é de uma versão anterior do site: o servidor não conhece mais esta ação, e nada foi salvo. */
export const telaAntiga = (e: unknown) => unstable_isUnrecognizedActionError(e);

/**
 * Chama uma ação do servidor sem derrubar a tela. Se a internet cair ou o servidor falhar, volta um erro comum
 * (a tela mostra o aviso e o que foi digitado continua lá). Redirecionamentos do Next passam direto.
 */
export async function semQueda<T>(acao: () => Promise<T>): Promise<T | { ok: false; erro: string }> {
  try {
    return await acao();
  } catch (e) {
    unstable_rethrow(e);
    if (telaAntiga(e)) return { ok: false, erro: "O site foi atualizado e nada foi salvo. Recarregue a página e tente de novo." };
    console.error(e);
    return {
      ok: false,
      // A resposta pode ter se perdido depois de salvar: por isso "confira", e não "nada foi salvo".
      erro: ehErroDeRede(e) ? "A conexão caiu. Confira se salvou antes de tentar de novo." : "Algo deu errado. Confira se salvou antes de tentar de novo.",
    };
  }
}
