"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { hojeISO } from "@/lib/financas/datas";
import { deslocarMes, mesSelecionado } from "@/lib/financas/periodo";

const COM_MES = ["/transacoes", "/resumo", "/vencimentos", "/painel", "/relatorios", "/calendario"];

/** Contas, cadastros e documentos são os de hoje, e as filas juntam todos os meses: ali o seletor não mudaria nada. */
export const mudaComOMes = (caminho: string, fila: string | null) => (caminho === "/" || COM_MES.some((t) => caminho.startsWith(t))) && !fila;

/** Mês global (?mes=aaaa-mm) e helpers para manter o mês ao navegar. */
export function useMes() {
  const params = useSearchParams();
  const router = useRouter();
  const caminho = usePathname();
  const bruto = params.get("mes");
  const atualDeHoje = hojeISO().slice(0, 7);
  const mes = mesSelecionado(bruto, hojeISO());

  function irPara(novo: string) {
    const p = new URLSearchParams(params.toString());
    if (novo === atualDeHoje) p.delete("mes");
    else p.set("mes", novo);
    const q = p.toString();
    const alvo = `${caminho}${q ? `?${q}` : ""}`;
    // Para o nome do mês e a tela entrarem pelo lado certo (ver TransicaoMes e .mes-rotulo).
    document.documentElement.dataset.direcao = novo > mes ? "frente" : "tras";
    window.dispatchEvent(new CustomEvent("navegar", { detail: alvo }));
    router.push(alvo, { scroll: false });
  }

  return {
    mes,
    vale: mudaComOMes(caminho, params.get("fila")),
    ehMesAtual: mes === atualDeHoje,
    irPara,
    anterior: () => irPara(deslocarMes(mes, -1)),
    proximo: () => irPara(deslocarMes(mes, 1)),
    /** href com o mês selecionado preservado */
    link: (href: string) => (bruto ? `${href}?mes=${bruto}` : href),
  };
}
