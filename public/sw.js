/* Saldo — service worker: abre as telas sem internet e mostra as notificações. */
const VERSAO = "saldo-v2";
const ESTATICO = `${VERSAO}-estatico`;
const PAGINAS = `${VERSAO}-paginas`;

const SEM_INTERNET = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sem internet · Saldo</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#24170f;color:#f6ede5;text-align:center;padding:24px}
main{max-width:340px}h1{font-size:22px;margin:16px 0 8px}p{color:#cab6a6;margin:0 0 20px}
button{font:inherit;font-weight:600;border:0;border-radius:999px;padding:12px 22px;background:#f58f5c;color:#2f1204}
</style></head><body><main><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#cab6a6" stroke-width="2" stroke-linecap="round" aria-hidden="true">
<path d="M12 20h.01M8.5 16.43a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M2 2l20 20"/></svg>
<h1>Sem internet</h1><p>Esta tela ainda não foi aberta neste aparelho. Volte ao Início: as telas que você já abriu funcionam sem internet, e o que você lançar é enviado depois.</p>
<button onclick="location.href='/'">Ir para o Início</button></main></body></html>`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (!k.startsWith(VERSAO)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

const podeGuardar = (res) => res && res.ok && res.type === "basic" && !res.redirected;

async function cacheAntes(req) {
  const cache = await caches.open(ESTATICO);
  const guardado = await cache.match(req);
  if (guardado) return guardado;
  const res = await fetch(req);
  if (podeGuardar(res)) cache.put(req, res.clone());
  return res;
}

/** Dados de tela (RSC) mudam a cada pedido no parâmetro _rsc: guarda pelo endereço sem ele. */
function chaveRsc(url) {
  const u = new URL(url);
  u.searchParams.delete("_rsc");
  u.searchParams.set("__rsc", "1");
  return u.toString();
}

async function redeAntes(event, ehNavegacao) {
  const req = event.request;
  const chave = ehNavegacao ? req.url : chaveRsc(req.url);
  const cache = await caches.open(PAGINAS);
  try {
    const res = await fetch(req);
    if (podeGuardar(res)) event.waitUntil(cache.put(chave, res.clone()));
    return res;
  } catch (erro) {
    const guardado = (await cache.match(chave)) || (ehNavegacao ? await cache.match(chave, { ignoreSearch: true }) : undefined);
    if (guardado) return guardado;
    if (ehNavegacao) return new Response(SEM_INTERNET, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    throw erro; // o app faz a navegação completa e cai na página acima
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/auth") || url.pathname.startsWith("/api/") || url.pathname === "/compartilhar" || url.pathname === "/entrar") return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheAntes(req));
    return;
  }
  const ehNavegacao = req.mode === "navigate";
  const ehRsc = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  // Pré-carregamentos parciais não substituem a tela inteira guardada.
  if (ehRsc && req.headers.get("Next-Router-Prefetch")) return;
  if (ehNavegacao || ehRsc) event.respondWith(redeAntes(event, ehNavegacao));
});

self.addEventListener("message", (event) => {
  if (event.data === "limpar") event.waitUntil(caches.delete(PAGINAS));
});

// ------------------------------------------------------------------ notificações
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { corpo: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(d.titulo || "Saldo", {
      body: d.corpo || "",
      icon: "/icons/icone-192.png",
      badge: "/icons/icone-192.png",
      tag: d.tag || undefined,
      lang: "pt-BR",
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const j of janelas) {
        if (new URL(j.url).origin === self.location.origin) {
          await j.focus();
          return j.navigate(destino);
        }
      }
      return self.clients.openWindow(destino);
    })(),
  );
});
