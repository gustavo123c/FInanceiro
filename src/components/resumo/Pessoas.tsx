import { totaisPorPessoa } from "@/lib/financas/calculos";
import { formatarBRL } from "@/lib/financas/dinheiro";

export function Pessoas({ pessoas }: { pessoas: ReturnType<typeof totaisPorPessoa> }) {
  return (
    <section aria-labelledby="titulo-pessoas-r" className="painel">
      <h2 id="titulo-pessoas-r" className="titulo-secao mb-3">
        Quanto foi para cada pessoa?
      </h2>
      {pessoas.length === 0 ? (
        <p className="text-texto-2 text-[14px]">Nenhuma transação com pessoas no período.</p>
      ) : (
        <table className="w-full text-[13px]">
          <thead className="text-texto-3 text-left text-[12px]">
            <tr>
              <th className="pb-2 font-medium">Pessoa</th>
              <th className="pb-2 text-right font-medium">Enviou</th>
              <th className="pb-2 text-right font-medium">Recebeu</th>
              <th className="pb-2 text-right font-medium">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.pessoa} className="border-borda border-t">
                <td className="py-2 font-medium">{p.pessoa}</td>
                <td className="valor py-2 text-right">{formatarBRL(p.enviado)}</td>
                <td className="valor py-2 text-right">{formatarBRL(p.recebido)}</td>
                <td className={`valor py-2 text-right ${p.saldo > 0 ? "text-entrada" : ""}`}>{formatarBRL(p.saldo, { sinal: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
