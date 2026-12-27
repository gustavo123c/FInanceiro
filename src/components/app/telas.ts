"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookUser,
  CalendarClock,
  CalendarDays,
  CreditCard,
  FileBarChart,
  FileText,
  Gauge,
  Home,
  Hourglass,
  Inbox,
  Landmark,
  LifeBuoy,
  Link2,
  List,
  ListChecks,
  PiggyBank,
  Settings,
  UserRoundCheck,
} from "lucide-react";
import type { DadosApp } from "@/lib/tipos-app";
import { useApp } from "./contexto";
import { useMes } from "./navegacao";
import { useDestino } from "./NavegacaoFluida";

interface Tela {
  href: string;
  rotulo: string;
  Icone: typeof Home;
  /** Fila de lançamentos (?fila=): a mesma tela com outro recorte. */
  fila?: "espera" | "revisao" | "meus";
  contagem?: keyof DadosApp["contagens"];
  /** Só aparece quando faz sentido para esta empresa e esta pessoa. */
  quando?: (d: DadosApp) => boolean;
}

const emEquipe = (c: "revisao" | "meus") => (d: DadosApp) => d.equipe.length > 1 || d.contagens[c] > 0;

/** Todas as telas do site. A lateral, o "Mais" do celular, a busca (Ctrl K) e o título do topo saem daqui. */
const GRUPOS: { titulo: string | null; telas: Tela[] }[] = [
  {
    titulo: null,
    telas: [
      { href: "/", rotulo: "Visão geral", Icone: Home },
      { href: "/transacoes", rotulo: "Lançamentos", Icone: List },
      { href: "/resumo", rotulo: "Resumo do mês", Icone: BarChart3 },
    ],
  },
  {
    titulo: "Dinheiro",
    telas: [
      { href: "/vencimentos", rotulo: "A pagar e a receber", Icone: CalendarClock, contagem: "vencidos" },
      { href: "/transacoes", fila: "espera", rotulo: "Na espera", Icone: Hourglass, contagem: "espera" },
      { href: "/contas", rotulo: "Contas", Icone: Landmark },
      { href: "/cartao", rotulo: "Cartão de crédito", Icone: CreditCard },
      { href: "/conciliacao", rotulo: "Conciliação", Icone: ListChecks },
      { href: "/bancos", rotulo: "Bancos", Icone: Link2, quando: (d) => d.bancos },
    ],
  },
  {
    titulo: "Planejar",
    telas: [
      { href: "/calendario", rotulo: "Calendário", Icone: CalendarDays },
      { href: "/cofrinhos", rotulo: "Cofrinhos", Icone: PiggyBank },
      { href: "/plano", rotulo: "Plano para o azul", Icone: LifeBuoy },
    ],
  },
  {
    titulo: "Análise",
    telas: [
      { href: "/painel", rotulo: "Painel executivo", Icone: Gauge },
      { href: "/relatorios", rotulo: "Relatórios", Icone: FileBarChart },
    ],
  },
  {
    titulo: "Aprovações",
    telas: [
      { href: "/transacoes", fila: "revisao", rotulo: "Aguardando aprovação", Icone: Inbox, contagem: "revisao", quando: emEquipe("revisao") },
      { href: "/transacoes", fila: "meus", rotulo: "Atribuídos a mim", Icone: UserRoundCheck, contagem: "meus", quando: emEquipe("meus") },
    ],
  },
  {
    titulo: "Empresa",
    telas: [
      { href: "/cadastros", rotulo: "Cadastros", Icone: BookUser },
      { href: "/documentos", rotulo: "Documentos", Icone: FileText },
      { href: "/atividade", rotulo: "Histórico", Icone: Activity, quando: (d) => d.papel === "admin" },
      { href: "/ajustes", rotulo: "Ajustes", Icone: Settings },
    ],
  },
];

export const tituloDaTela = (caminho: string) =>
  caminho.startsWith("/adicionar")
    ? "Importar planilha"
    : (GRUPOS.flatMap((g) => g.telas).find((t) => !t.fila && t.href !== "/" && caminho.startsWith(t.href))?.rotulo ?? "Visão geral");

export interface TelaPronta {
  chave: string;
  href: string;
  rotulo: string;
  Icone: typeof Home;
  ativa: boolean;
  contagem: number;
}

/** As telas que esta pessoa vê, com endereço (mantendo o mês), contagem e qual está aberta. */
export function useTelas(): { titulo: string | null; telas: TelaPronta[] }[] {
  const { dados } = useApp();
  const { link } = useMes();
  // A marca corre para o item na hora do clique, antes de a tela chegar.
  const destino = useDestino();
  const caminhoAtual = usePathname();
  const paramsAtuais = useSearchParams();
  const caminho = destino ? destino.split("?")[0] : caminhoAtual;
  const params = destino ? new URLSearchParams(destino.split("?")[1]) : paramsAtuais;
  const fila = caminho.startsWith("/transacoes") ? params.get("fila") : null;
  const endereco = (t: Tela) => {
    const base = link(t.href);
    return t.fila ? `${base}${base.includes("?") ? "&" : "?"}fila=${t.fila}` : base;
  };
  return GRUPOS.map((g) => ({
    titulo: g.titulo,
    telas: g.telas
      .filter((t) => !t.quando || t.quando(dados))
      .map((t) => ({
        chave: t.fila ?? t.href,
        href: endereco(t),
        rotulo: t.rotulo,
        Icone: t.Icone,
        contagem: t.contagem ? dados.contagens[t.contagem] : 0,
        ativa:
          t.href === "/" ? caminho === "/" : caminho.startsWith(t.href) && (t.fila ?? null) === (t.href === "/transacoes" && fila !== "abertos" ? fila : null),
      })),
  })).filter((g) => g.telas.length > 0);
}
