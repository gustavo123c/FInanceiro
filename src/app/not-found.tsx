import type { Metadata } from "next";
import Link from "next/link";
import { SearchX } from "lucide-react";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <main className="px-5">
      <div className="card vazio mx-auto my-10 max-w-lg">
        <span className="vazio-icone">
          <SearchX className="size-5" aria-hidden />
        </span>
        <h1 className="font-medium">Página não encontrada</h1>
        <p className="text-texto-2 max-w-sm text-[13px]">O endereço mudou ou não existe.</p>
        <Link href="/" className="btn btn-primario btn-sm mt-3">
          Ir para o início
        </Link>
      </div>
    </main>
  );
}
