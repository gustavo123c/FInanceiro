"use client";

import { useRef } from "react";
import { cancelarLancamentos, criarLancamento } from "@/app/acoes-lancamentos";
import { IconeCategoria } from "@/components/Icone";
import { semQueda, telaAntiga } from "@/lib/acao-cliente";
import { adicionarNaFila, ehErroDeRede, semInternet, type DadosFila } from "@/lib/fila-offline";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { dizerData } from "@/lib/financas/frase";
import { FORMAS_PAGAMENTO } from "@/lib/financas/tipos";
import { paraEnvio, type EstadoLancamento } from "./CamposLancamento";
import { useApp } from "./contexto";

export interface Compra {
  estado: EstadoLancamento;
  parcelas: number;
}

/** As compras lidas de uma frase só ("gás 110 e água 20"), para conferir antes de salvar. */
export function VariasCompras({ compras, hoje, onUmaSo }: { compras: Compra[]; hoje: string; onUmaSo: () => void }) {
  const { dados } = useApp();
  const total = compras.reduce((s, { estado: e }) => s + (e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos), 0);
  return (
    <section aria-label="Lançamentos lidos do texto">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold">São {compras.length} lançamentos</h3>
        <span className="valor text-texto-2 text-[14px]">{formatarBRL(total, { sinal: true })}</span>
      </div>
      <ul className="border-borda-forte divide-borda mt-2 divide-y border-y">
        {compras.map(({ estado: e, parcelas }, i) => {
          const cat = dados.categorias.find((c) => c.id === e.categoriaId);
          const detalhes = [
            e.tipo === "saida"
              ? (cat?.nome ?? "Sem categoria")
              : e.tipo === "entrada"
                ? "Entrada"
                : e.tipo === "investimento"
                  ? "Investimento"
                  : "Transferência",
            dizerData(e.data, hoje),
            e.pessoa !== e.descricao && e.pessoa,
            e.formaPagamento && FORMAS_PAGAMENTO[e.formaPagamento],
            parcelas > 1 && `${parcelas}×`,
          ].filter(Boolean);
          return (
            <li key={i} className="flex items-center gap-3 py-2.5">
              <span
                aria-hidden
                className="bg-superficie-2 grid size-9 shrink-0 place-items-center rounded-lg"
                style={cat && { background: `color-mix(in srgb, ${cat.cor} 18%, transparent)`, color: cat.cor }}
              >
                <IconeCategoria nome={cat?.icone ?? null} tipo={e.tipo} className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{e.descricao}</span>
                <span className="text-texto-2 block truncate text-[13px]">{detalhes.join(" · ")}</span>
              </span>
              <span className={`valor text-[15px] font-medium ${e.tipo === "entrada" ? "text-entrada" : ""}`}>
                {formatarBRL(e.tipo === "entrada" ? e.valorCentavos : -e.valorCentavos, { sinal: true })}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-texto-2 text-[13px]">Para mudar algo, corrija o texto acima.</p>
        <button type="button" onClick={onUmaSo} className="text-marca min-h-11 text-[14px] font-medium hover:underline">
          É um lançamento só
        </button>
      </div>
    </section>
  );
}

type Fim = { fim: "tudo" } | { fim: "guardado"; recarregar?: boolean } | { fim: "duplicata"; aviso: string } | { fim: "erro"; erro: string };

/** Salva uma compra de cada vez. Tentar de novo continua de onde parou: o que já entrou não entra outra vez. */
export function useSalvarVarias() {
  const { dados, toast, destacar } = useApp();
  const envio = useRef<{ conteudo: string; codigos: string[]; ids: string[][] } | null>(null);

  async function salvar(compras: Compra[], confirmarDuplicata: boolean): Promise<Fim> {
    const pedidos: DadosFila[] = compras.map(({ estado, parcelas }) => ({
      ...paraEnvio(estado, dados),
      categoriaSugeridaId: estado.categoriaId,
      ...(parcelas > 1 && { parcelas }),
      empresaId: dados.empresa.id,
    }));
    const conteudo = JSON.stringify(pedidos);
    if (envio.current?.conteudo !== conteudo) envio.current = { conteudo, codigos: pedidos.map(() => crypto.randomUUID()), ids: [] };
    const { codigos, ids } = envio.current;
    const guardar = (motivo: string, talvezEnviado: boolean) => {
      const faltam = pedidos.slice(ids.length);
      faltam.forEach((p, k) =>
        adicionarNaFila(
          dados.perfil.id,
          { ...p, envioId: codigos[ids.length + k] },
          `${p.descricao || p.pessoa || "Lançamento"} ${formatarBRL(p.valorCentavos)}`,
          talvezEnviado && k === 0,
          dados.empresa.nome,
        ),
      );
      envio.current = null;
      toast({
        mensagem: `${motivo}: ${faltam.length === 1 ? "1 lançamento ficou guardado e será enviado" : `${faltam.length} lançamentos ficaram guardados e serão enviados`} sozinho${faltam.length === 1 ? "" : "s"}.`,
        duracao: 6000,
      });
    };
    if (semInternet()) {
      guardar("Sem internet", false);
      return { fim: "guardado" };
    }
    while (ids.length < pedidos.length) {
      const i = ids.length;
      let r: Awaited<ReturnType<typeof criarLancamento>>;
      try {
        r = await criarLancamento({ ...pedidos[i], envioId: codigos[i], confirmarDuplicata });
      } catch (e) {
        if (ehErroDeRede(e)) {
          guardar("Sem internet", true);
          return { fim: "guardado" };
        }
        if (telaAntiga(e)) {
          guardar("O site foi atualizado", false);
          return { fim: "guardado", recarregar: true };
        }
        return { fim: "erro", erro: `Não foi possível salvar “${pedidos[i].descricao}”. Tente de novo.` };
      }
      if (!r.ok) return "duplicata" in r ? { fim: "duplicata", aviso: r.duplicata } : { fim: "erro", erro: r.erro };
      ids.push(r.ids ?? [r.id]);
      // O "salvar mesmo assim" responde por uma compra; a próxima repetida pergunta de novo.
      confirmarDuplicata = false;
    }
    envio.current = null;
    destacar(ids[0][0]);
    toast({
      mensagem: `${ids.length} lançamentos salvos`,
      acao: {
        rotulo: "Desfazer",
        executar: async () => {
          const c = await semQueda(() => cancelarLancamentos(ids.flat()));
          if (!c.ok) toast({ mensagem: "Não foi possível desfazer. Os lançamentos continuam salvos.", tipo: "erro" });
        },
      },
    });
    return { fim: "tudo" };
  }
  return salvar;
}
