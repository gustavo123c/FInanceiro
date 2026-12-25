const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * O dia na margem, como num diário: regra de toda lista com data no site.
 * É só para os olhos. Quem usa põe a data por extenso no texto ou no nome da seção.
 */
export function Dia({ dia, hoje, comMes, tom = "" }: { dia: string | null; hoje: string; comMes?: boolean; tom?: string }) {
  const ehHoje = dia === hoje;
  const embaixo = !dia ? "data" : ehHoje ? "hoje" : comMes ? MESES[Number(dia.slice(5, 7)) - 1] : SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
  const cor = tom || (ehHoje ? "text-marca" : "");
  return (
    <span aria-hidden className={`block leading-none ${cor}`}>
      <span className={`tabular block font-semibold ${dia ? "text-[18px]" : "text-texto-2 text-[13px]"}`}>{dia ? Number(dia.slice(8)) : "sem"}</span>
      <span className={`mt-1 block ${dia ? "text-[12px]" : "text-[13px] font-semibold"} ${cor || "text-texto-2"}`}>{embaixo}</span>
    </span>
  );
}
