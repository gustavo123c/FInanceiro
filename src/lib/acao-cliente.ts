import { unstable_rethrow } from "next/navigation";
import { ehErroDeRede } from "@/lib/fila-offline";

/**
 * Chama uma ação do servidor sem derrubar a tela. Se a internet cair ou o servidor falhar, volta um erro comum
 * (a tela mostra o aviso e o que foi digitado continua lá). Redirecionamentos do Next passam direto.
 */
export async function semQueda<T>(acao: () => Promise<T>): Promise<T | { ok: false; erro: string }> {
  try {
    return await acao();
  } catch (e) {
    unstable_rethrow(e);
    console.error(e);
    return {
      ok: false,
      // A resposta pode ter se perdido depois de salvar: por isso "confira", e não "nada foi salvo".
      erro: ehErroDeRede(e) ? "A conexão caiu. Confira se salvou antes de tentar de novo." : "Algo deu errado. Confira se salvou antes de tentar de novo.",
    };
  }
}
