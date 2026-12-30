import type { Metadata } from "next";
import Link from "next/link";
import { Marca } from "@/components/Marca";
import { Animacoes } from "./Animacoes";
import { CenaExtrato } from "./CenaExtrato";
import { CenaMes } from "./CenaMes";
import { AoRolar } from "@/components/efeitos/AoRolar";
import { Ponteiro } from "@/components/efeitos/Ponteiro";
import { MenuInicio } from "./MenuInicio";
import { LivroVivo, ProvedorLivro, SaldoFinal } from "./Livro";
import "./inicio.css";

const DESCRICAO = "Escreva “uber 24,50” e o Saldo faz a conta. Controle de gastos para você e para o seu negócio, de graça e sem e-mail.";

export const metadata: Metadata = {
  title: { absolute: "Saldo: seus gastos, sem planilha" },
  description: DESCRICAO,
  alternates: { canonical: "/" },
  openGraph: { title: "Seus gastos, sem planilha.", description: DESCRICAO, url: "/", siteName: "Saldo", locale: "pt_BR", type: "website" },
  twitter: { card: "summary_large_image" },
};

const NEGOCIO = [
  ["A pagar e a receber", "Vencimentos, parcelas e o que já atrasou."],
  ["Conciliação", "O extrato do banco de um lado, os seus lançamentos do outro."],
  ["Relatórios", "Por categoria, centro de custo ou empreendimento, prontos para baixar."],
  ["Equipe", "Cada pessoa com um papel. Toda mudança fica no histórico."],
  ["Documentos", "Nota, boleto e contrato guardados junto do lançamento."],
];

const DADOS = [
  ["Quem vê", "Você e quem você convidar, cada um com o papel que você der. Quem cuida do site tem acesso técnico ao banco de dados."],
  ["Onde fica", "Em um banco de dados na nuvem, o Supabase. Uma empresa nunca vê os dados da outra."],
  ["Senha do banco", "O Saldo não pede. Você envia o extrato, e só."],
  ["Inteligência artificial", "É opcional. Quando está ligada, o que você pergunta e parte dos lançamentos vão para a Anthropic responder, e o site avisa."],
  ["Se quiser sair", "Baixe seus lançamentos em Excel e exclua a conta nos Ajustes. As cópias de segurança automáticas somem em até 8 semanas."],
];

const PERGUNTAS = [
  ["É de graça mesmo?", "É. São até 300 lançamentos por mês e duas pessoas na mesma empresa, sem cartão."],
  [
    "Por que não pede e-mail?",
    "Porque não precisa: você entra com um usuário e uma senha. O outro lado disso é que não dá para recuperar a senha por e-mail. Guarde a sua em um lugar seguro.",
  ],
  ["Conecta direto com o meu banco?", "Ainda não. Você baixa o extrato no aplicativo do banco, em OFX, CSV ou Excel, e envia para o Saldo."],
  ["Funciona no celular?", "Funciona, e dá para instalar na tela de início. Se a internet cair, o que você lançar fica guardado e é enviado depois."],
];

export default function Inicio() {
  return (
    <ProvedorLivro>
      <div className="inicio">
        <header className="ini-fixo barra-fixa">
          <div className="ini-largura ini-topo">
            <Marca />
            <MenuInicio />
            <nav aria-label="Acesso">
              <Animacoes soQuandoParado />
              <Link href="/entrar">Entrar</Link>
              <Link href="/entrar#criar" className="ini-botao" data-ima>
                Criar conta
              </Link>
            </nav>
          </div>
        </header>

        <main>
          <section className="ini-largura ini-abertura">
            <h1>
              Seus gastos,
              <br />
              sem planilha.
            </h1>
            <p>Escreva como você fala. O Saldo entende o que foi, escolhe a categoria e refaz a conta.</p>
            <LivroVivo />
          </section>

          <CenaExtrato />
          <CenaMes />

          <section id="negocio" data-fundo-marca className="cena-negocio" aria-labelledby="titulo-negocio">
            <div className="ini-largura">
              <h2 id="titulo-negocio" className="ao-rolar">
                Serve para a casa.
                <br />E para o seu negócio.
              </h2>
              <dl>
                {NEGOCIO.map(([nome, texto]) => (
                  <div key={nome} className="ao-rolar">
                    <dt>{nome}</dt>
                    <dd>{texto}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section id="dados" className="ini-largura cena-dados" aria-labelledby="titulo-dados">
            <h2 id="titulo-dados" className="ao-rolar">
              Seus dados, sem letra miúda.
            </h2>
            <dl>
              {DADOS.map(([nome, texto]) => (
                <div key={nome} className="ao-rolar">
                  <dt>{nome}</dt>
                  <dd>{texto}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="perguntas" className="ini-largura cena-perguntas" aria-labelledby="titulo-perguntas">
            <h2 id="titulo-perguntas" className="ao-rolar">
              Antes de começar
            </h2>
            <div>
              {PERGUNTAS.map(([pergunta, resposta]) => (
                <details key={pergunta} name="perguntas" className="ao-rolar">
                  <summary>{pergunta}</summary>
                  <p>{resposta}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="cena-fecho" aria-labelledby="titulo-fecho">
            <div className="ini-largura">
              <SaldoFinal />
              <div className="fecho-convite">
                <h2 id="titulo-fecho">Agora com os seus números.</h2>
                <Link href="/entrar#criar" className="ini-botao ini-botao-grande" data-ima>
                  Criar conta grátis
                </Link>
              </div>
            </div>
          </section>
        </main>

        <footer className="ini-largura ini-rodape">
          <Marca />
          <nav aria-label="Rodapé">
            <Animacoes />
            <Link href="/privacidade">Privacidade</Link>
            <Link href="/entrar">Entrar</Link>
          </nav>
        </footer>
        <AoRolar className="ini-voltar" />
        <Ponteiro linhas />
      </div>
    </ProvedorLivro>
  );
}
