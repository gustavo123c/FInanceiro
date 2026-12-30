import { SimboloSaldo } from "@/components/ui/Marca";

/** Símbolo e nome, nas páginas de fora (inicial, entrar, privacidade). */
export function Marca({ sobreMarca = false }: { sobreMarca?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <span className={`grid size-[34px] place-items-center rounded-[10px] ${sobreMarca ? "bg-marca-texto text-marca" : "bg-marca text-superficie"}`}>
        <SimboloSaldo className="size-[21px]" />
      </span>
      <span className="marca-nome">Saldo</span>
    </span>
  );
}
