import { FlaskConical } from "lucide-react";

export function AvisoSimulado({ className = "" }: { className?: string }) {
  return (
    <p role="note" className={`border-borda bg-superficie-2 flex items-start gap-2.5 rounded-lg border p-3 text-[13.5px] ${className}`}>
      <FlaskConical className="text-alerta mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <strong className="font-semibold">Ambiente simulado.</strong> Estes bancos não existem e os dados são inventados. Nada aqui se conecta a um banco de
        verdade.
      </span>
    </p>
  );
}
