"use client";

import { useRef } from "react";
import { formatarBRL } from "@/lib/financas/dinheiro";
import { cancelarLancamentos, criarLancamento } from "@/app/acoes-lancamentos";
import { paraEnvio, type EstadoLancamento } from "../CamposLancamento";
import { useApp } from "../contexto";
import { enviarAnexo } from "@/lib/enviar-anexo";
import { adicionarNaFila, ehErroDeRede, semInternet, type DadosFila } from "@/lib/fila-offline";
import { semQueda, telaAntiga } from "@/lib/acao-cliente";

type Fim = { fim: "tudo" | "guardado" } | { fim: "duplicata"; aviso: string } | { fim: "erro"; erro: string };

interface Pedido {
  estado: EstadoLancamento;
  /** Categoria que o site sugeriu: se a pessoa trocou, ele aprende */
  sugeridaId: string | null;
  parcelas: number;
  arquivos: File[];
}

/** Salva um lançamento com os anexos. Sem internet, guarda no aparelho. Os avisos de sucesso saem daqui; os de erro, na janela. */
export function useSalvarUm() {
  const { dados, toast, destacar } = useApp();
  const ultimoEnvio = useRef<{ conteudo: string; id: string | undefined } | null>(null);

  /** Continua mesmo com a janela fechada: o lançamento já está salvo. */
  async function anexar(lista: File[], transacaoId: string) {
    if (!lista.length) return;
    toast({ mensagem: lista.length === 1 ? "Enviando o anexo…" : `Enviando ${lista.length} anexos…` });
    const falhas: string[] = [];
    for (const a of lista) {
      const r = await enviarAnexo(a, { tipo: "transacao", id: transacaoId });
      if (!r.ok) falhas.push(`${a.name}: ${r.erro}`);
    }
    if (falhas.length) toast({ mensagem: `O lançamento foi salvo, mas faltou anexo. ${falhas[0]}`, tipo: "erro", duracao: 12000 });
    else toast({ mensagem: lista.length === 1 ? "Arquivo anexado" : `${lista.length} arquivos anexados` });
  }

  async function salvar({ estado, sugeridaId, parcelas, arquivos }: Pedido, confirmarDuplicata: boolean): Promise<Fim> {
    const envio: DadosFila = {
      ...paraEnvio(estado, dados),
      confirmarDuplicata,
      categoriaSugeridaId: sugeridaId,
      ...(parcelas > 1 && { parcelas }),
      empresaId: dados.empresa.id,
    };
    // Tentar de novo sem mudar nada repete o mesmo código: se o primeiro pedido chegou, o banco não grava outro.
    const conteudo = JSON.stringify(envio);
    if (ultimoEnvio.current?.conteudo !== conteudo) ultimoEnvio.current = { conteudo, id: crypto.randomUUID?.() };
    envio.envioId = ultimoEnvio.current.id;
    // Sem internet: guarda no aparelho e envia sozinho quando a conexão voltar.
    const guardar = (talvezEnviado: boolean, motivo = "Sem internet") => {
      const resumo = `${envio.descricao || envio.pessoa || "Lançamento"} ${formatarBRL(envio.valorCentavos)}`;
      adicionarNaFila(dados.perfil.id, envio, resumo, talvezEnviado, dados.empresa.nome);
      navigator.vibrate?.(10);
      toast({
        mensagem: `${motivo}: “${resumo}” ficou guardado e será enviado ${motivo === "Sem internet" ? "quando a conexão voltar" : "em instantes"}.${arquivos.length ? " Os arquivos não: anexe de novo depois." : ""}`,
        duracao: arquivos.length ? 10000 : 6000,
      });
      ultimoEnvio.current = null;
    };
    if (semInternet()) {
      guardar(false);
      return { fim: "guardado" };
    }
    let r: Awaited<ReturnType<typeof criarLancamento>>;
    try {
      r = await criarLancamento(envio);
    } catch (e) {
      if (ehErroDeRede(e)) {
        guardar(true);
        return { fim: "guardado" };
      }
      if (telaAntiga(e)) {
        // Guarda e recarrega: na versão nova, a fila envia sozinha.
        guardar(false, "O site foi atualizado");
        setTimeout(() => window.location.reload(), arquivos.length ? 6000 : 1800);
        return { fim: "guardado" };
      }
      return { fim: "erro", erro: "Não foi possível salvar. Tente de novo." };
    }
    if (!r.ok) return "duplicata" in r ? { fim: "duplicata", aviso: r.duplicata } : { fim: "erro", erro: r.erro };
    destacar(r.id);
    toast({
      mensagem: r.mensagem,
      // Mensagens longas (parcelas, gasto fora do normal) ficam mais tempo na tela.
      duracao: r.mensagem.length > 60 ? 8000 : undefined,
      acao: {
        rotulo: "Desfazer",
        executar: async () => {
          const c = await semQueda(() => cancelarLancamentos(r.ids ?? [r.id]));
          if (!c.ok) toast({ mensagem: "Não foi possível desfazer. O lançamento continua salvo.", tipo: "erro" });
        },
      },
    });
    void anexar(arquivos, r.id);
    ultimoEnvio.current = null;
    return { fim: "tudo" };
  }
  return salvar;
}
