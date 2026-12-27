// Assistente: cofrinhos e fatura do cartão.
import { type Contexto, type Resposta, brl, diaMes } from "./assistente-base";
import { cofrinhoNoTexto, situacaoDoCofrinho } from "./cofrinhos";
import { formatarData, prazo } from "./datas";

/** "Quanto falta pra viagem?", "como estão meus cofrinhos?" */
export function comoVaoOsCofrinhos({ p, d, hoje }: Contexto): Resposta | null {
  if (!d.cofrinhos) return null;
  const geral = /\bcofrinhos?\b/.test(p);
  const citado = cofrinhoNoTexto(p, d.cofrinhos);
  const fala = /\b(falta\w*|guardei|guardad[oa]|guardar|juntei|juntar|objetivo|tenho)\b/.test(p);
  if (!geral && !(citado && fala)) return null;
  const link = { href: "/cofrinhos", rotulo: "Abrir cofrinhos" };
  if (!d.cofrinhos.length) return { texto: "Você ainda não tem nenhum cofrinho. Crie um com o valor e o prazo, e eu acompanho.", link };
  const dizer = (c: NonNullable<typeof d.cofrinhos>[number]) => {
    const s = situacaoDoCofrinho(c, c.guardado, hoje);
    if (s.ritmo === "completo") return `${c.nome}: objetivo alcançado, com ${brl(c.guardado)}`;
    const meta = `${c.nome}: ${brl(c.guardado)} de ${brl(c.objetivoCentavos)}, faltam ${brl(s.falta)}`;
    return s.porMes ? `${meta}. São ${brl(s.porMes)} por mês até ${formatarData(c.prazo)}` : meta;
  };
  const quais = citado ? [citado] : d.cofrinhos;
  if (quais.length === 1) return { texto: `${dizer(quais[0])}.`, link };
  return { texto: `Você tem ${brl(quais.reduce((s, c) => s + c.guardado, 0))} em ${quais.length} cofrinhos.`, itens: quais.map(dizer), link };
}

/** "Quanto está a fatura?", "qual o melhor dia para comprar?" */
export function faturaDoCartao({ p, d, hoje }: Contexto): Resposta | null {
  const c = d.cartao;
  const melhorDia = /\bmelhor dia\b.*\b(comprar|compra|cartao)\b/.test(p);
  // "Quanto paguei de fatura" é um gasto que já aconteceu, e outra resposta cuida dele.
  if (!c || !(melhorDia || (/\bfaturas?\b/.test(p) && !/\b(paguei|passad[oa]|anterior)\b/.test(p)))) return null;
  const link = { href: "/cartao", rotulo: "Abrir cartão" };
  if (melhorDia)
    return c.melhorDia
      ? { texto: `A partir de ${diaMes(c.melhorDia)}, a compra só cai na fatura seguinte. É quando você tem mais prazo para pagar.`, link }
      : { texto: "Para eu saber, informe em que dia a fatura fecha.", link };
  if (!c.aberta.compras.length && !c.fechada && !c.proximas.length)
    return { texto: "Não há compras no crédito lançadas. Marque quais foram no cartão, e eu separo por fatura.", link };
  return {
    texto: c.porMes
      ? `No cartão, este mês, são ${brl(c.aberta.total)}. Informe o dia em que a fatura fecha para eu separar certo.`
      : `A fatura aberta está em ${brl(c.aberta.total)} e fecha ${prazo(c.aberta.fecha, hoje)}${c.aberta.vence ? `, com vencimento em ${diaMes(c.aberta.vence)}` : ""}.`,
    itens: [
      ...(c.fechada ? [`A que já fechou é de ${brl(c.fechada.total)} e vence ${prazo(c.fechada.vence!, hoje)}`] : []),
      ...(c.comprometido > 0 ? [`Nos próximos meses já há ${brl(c.comprometido)} em parcelas`] : []),
    ],
    link,
    sugestoes: ["Qual o melhor dia para comprar?", "Posso gastar R$ 200?"],
  };
}
