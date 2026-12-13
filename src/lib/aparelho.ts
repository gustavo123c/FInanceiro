// "Chrome no Android", "Safari no iPhone"… para o aviso de novo acesso. Só o suficiente para reconhecer.

export function aparelhoDoNavegador(ua: string | null | undefined): string {
  if (!ua) return "um aparelho desconhecido";
  const sistema = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  const navegador = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : null;
  if (navegador && sistema) return `${navegador} no ${sistema}`;
  return navegador ?? sistema ?? "um aparelho desconhecido";
}
