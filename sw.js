// Abre sem internet: responde com o que está guardado e atualiza por trás.
const CACHE = 'meus-gastos', ARQUIVOS = ['./', 'estilo.css', 'contas.js', 'app.js', 'manifest.json', 'icone.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS))); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const rede = fetch(e.request).then(async r => { if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone()); return r; });
  e.waitUntil(rede.catch(() => {}));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(g => g || rede));
});
