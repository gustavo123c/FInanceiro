/** Esqueletos com o mesmo desenho das telas reais (sem pular layout ao carregar). */
export function EsqueletoPagina() {
  return (
    <div aria-busy="true" aria-label="Carregando" className="space-y-8">
      <div className="esqueleto h-11 w-64" />
      <div className="esqueleto h-56" />
      <div className="space-y-px">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="border-borda border-t py-3">
            <div className="esqueleto h-6" style={{ width: `${92 - i * 7}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EsqueletoSite() {
  return (
    <>
      <div className="border-borda bg-fundo sticky top-0 h-16 border-b" />
      <div className="container-app pt-8">
        <EsqueletoPagina />
      </div>
    </>
  );
}

export function Esqueleto() {
  return <EsqueletoPagina />;
}
