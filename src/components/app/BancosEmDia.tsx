"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { atualizarBancos } from "@/app/acoes-bancos";
import { semQueda } from "@/lib/acao-cliente";
import { resumoDoBanco } from "@/lib/bancos/resumo";
import { useApp } from "./contexto";

/** Espera a tela abrir antes de ir ao banco. */
const ESPERA = 4000;
/** Cada aparelho pergunta no máximo uma vez neste intervalo. Quem decide se já está na hora é o servidor. */
const INTERVALO = 3600_000;

/** Ao abrir o site, busca as transações novas dos bancos ligados e avisa se chegou alguma. */
export function BancosEmDia() {
  const { dados, podeEditar, toast } = useApp();
  const router = useRouter();
  const empresa = dados.bancos && podeEditar ? dados.empresa.id : null;
  useEffect(() => {
    if (!empresa) return;
    const chave = `saldo-bancos-${empresa}`;
    const relogio = setTimeout(async () => {
      try {
        if (Date.now() - Number(localStorage.getItem(chave) ?? 0) < INTERVALO) return;
        localStorage.setItem(chave, String(Date.now()));
      } catch {
        // Sem armazenamento no navegador: pergunta ao servidor mesmo assim.
      }
      const r = await semQueda(atualizarBancos);
      if (!r.ok) return; // ninguém pediu esta busca: sem internet, fica para a próxima
      if (r.falhas.length) toast({ mensagem: `Bancos: ${r.falhas[0]}`, tipo: "erro", duracao: 9000 });
      if (r.importadas) {
        const espera = r.importadas - r.lancadas;
        toast({
          mensagem: resumoDoBanco(r.importadas, r.lancadas),
          acao: espera ? { rotulo: "Conferir", executar: () => router.push("/conciliacao") } : { rotulo: "Ver", executar: () => router.push("/transacoes") },
        });
      }
    }, ESPERA);
    return () => clearTimeout(relogio);
  }, [empresa, toast, router]);
  return null;
}
