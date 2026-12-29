// Guarda o programa no aparelho para abrir sem internet. Nunca guarda nem envia dado de ficha.
const VERSAO = "plantao-teste-1";
const ARQUIVOS = ["./", "index.html", "app.js", "estilo.css", "manifest.webmanifest", "icone-192.png", "icone-512.png", "icone-mascara.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("plantao-") && k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: VERSAO }).then((r) => r || fetch(e.request)));
});
