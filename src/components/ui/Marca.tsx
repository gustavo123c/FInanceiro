/** Marca "Saldo": duas barras de razão (débito e crédito) que se equilibram. */
export function SimboloSaldo({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none">
      <rect x="3" y="5" width="18" height="5.5" rx="2" fill="currentColor" />
      <rect x="3" y="13.5" width="11" height="5.5" rx="2" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

/** Logo da empresa (se houver) ou monograma com as iniciais. */
export function LogoEmpresa({ nome, logoUrl, tamanho = 24 }: { nome: string; logoUrl?: string | null; tamanho?: number }) {
  const iniciais =
    nome
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "?";
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.42) };
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- logo externo definido pelo admin (https)
    return <img src={logoUrl} alt="" style={estilo} className="border-borda shrink-0 rounded-md border object-cover" />;
  }
  return (
    <span style={estilo} className="bg-tinta text-tinta-texto grid shrink-0 place-items-center rounded-md font-semibold tracking-tight" aria-hidden>
      {iniciais}
    </span>
  );
}
