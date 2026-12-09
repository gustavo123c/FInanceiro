/** Esqueletos com o mesmo desenho das telas reais (sem pular layout ao carregar). */
export function EsqueletoPagina() {
  return (
    <div aria-busy="true" aria-label="Carregando" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="esqueleto h-56 rounded-[14px]" />
        <div className="esqueleto h-40 rounded-[14px]" />
        <div className="esqueleto h-48 rounded-[14px]" />
      </div>
      <div className="space-y-3 lg:col-span-7">
        <div className="esqueleto h-6 w-48" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="esqueleto h-14 rounded-xl" />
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
