import type { Instrumentation } from "next";
import { registrarErro } from "@/lib/seguranca";

/** Todo erro que escapa no servidor vai para o registro da hospedagem, com a rota e o código que a tela de erro mostra. */
export const onRequestError: Instrumentation.onRequestError = (erro, _pedido, contexto) => {
  const digest = typeof erro === "object" && erro !== null && "digest" in erro ? ` ${String(erro.digest)}` : "";
  registrarErro(`${contexto.routeType} ${contexto.routePath}${digest}`, erro); // sem o endereço completo: a busca pode ter dados
};
