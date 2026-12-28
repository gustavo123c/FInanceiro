import type { Metadata } from "next";
import Link from "next/link";
import { Marca } from "@/components/Marca";

export const metadata: Metadata = {
  title: "Privacidade",
  description: "O que o Saldo guarda, onde fica, quem vê e como apagar.",
  alternates: { canonical: "/privacidade" },
};

const PARTES: [string, string[]][] = [
  [
    "O que o Saldo guarda",
    [
      "O nome e o usuário que você escolheu, e a senha em forma embaralhada, que não dá para ler de volta. O cadastro não pede e-mail, telefone nem CPF.",
      "O que você registra: lançamentos, contas, categorias, metas, extratos, planilhas, documentos anexados e comentários.",
      "O histórico de mudanças: quem alterou o quê e quando.",
      "Tentativas de entrar, para bloquear quem tenta adivinhar senhas. Se você ligar os avisos, também o endereço de notificação do aparelho.",
    ],
  ],
  [
    "Para que serve",
    ["Só para o site funcionar: mostrar suas contas, fazer os cálculos, avisar de vencimentos e proteger o acesso. Não há anúncios nem rastreadores."],
  ],
  [
    "Quem vê",
    [
      "Você e as pessoas que você convidar para a sua empresa, conforme o papel de cada uma. Uma empresa não vê os dados de outra.",
      "Quem cuida do site tem acesso técnico ao banco de dados.",
    ],
  ],
  [
    "Empresas que participam",
    [
      "Supabase: guarda o banco de dados e os documentos.",
      "O serviço que hospeda o site: recebe os seus acessos, como acontece em qualquer página da internet.",
      "Anthropic: só quando a inteligência artificial está ligada. Recebe o que você pergunta, os textos e imagens que você manda ler e os lançamentos necessários para responder.",
      "O navegador do seu aparelho (Google, Apple, Mozilla ou Microsoft): entrega as notificações, se você ligar os avisos.",
      "Essas empresas podem guardar dados fora do Brasil.",
    ],
  ],
  [
    "No seu aparelho",
    [
      "Um cookie mantém você conectado. O navegador também guarda as suas preferências, as telas para abrir sem internet e o que você lançou offline, até enviar.",
    ],
  ],
  [
    "Por quanto tempo",
    [
      "Enquanto a conta existir. Em Ajustes você baixa os seus lançamentos em Excel e exclui a conta quando quiser.",
      "Depois da exclusão, as cópias de segurança automáticas ainda guardam os dados por até 8 semanas e então são apagadas.",
    ],
  ],
  [
    "Seus direitos",
    ["Pela Lei Geral de Proteção de Dados, você pode ver, corrigir, baixar e apagar os seus dados. Tudo isso já está disponível dentro do site."],
  ],
];

export default function Privacidade() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
      <header className="flex items-center justify-between py-5">
        <Link href="/" aria-label="Saldo, página inicial">
          <Marca />
        </Link>
        <Link href="/entrar" className="inline-flex min-h-11 items-center px-3 text-[15px] font-medium hover:underline">
          Entrar
        </Link>
      </header>
      <main>
        <h1 className="mt-12 text-5xl leading-[0.95] font-semibold tracking-[-0.028em] sm:mt-20 sm:text-7xl">O que acontece com os seus dados.</h1>
        <div className="mt-14 sm:mt-20">
          {PARTES.map(([titulo, itens]) => (
            <section key={titulo} className="border-borda-forte border-t py-8 sm:grid sm:grid-cols-[13rem_1fr] sm:gap-8">
              <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
              <div className="text-texto-2 mt-3 max-w-[60ch] space-y-3 text-[17px] sm:mt-0">
                {itens.map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
