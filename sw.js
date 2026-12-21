/* Estante de Partituras - Service Worker offline.
   Registrado pelo app como sw.js?v=AAAA.MM.DD.N. A versão vem da URL. */
const V = new URL(self.location.href).searchParams.get('v') || 'dev';
const PREFIX = 'estante-';
const CACHE = PREFIX + V;
const SCOPE = new URL('./', self.location.href).href;
const INDEX = new URL('index.html', SCOPE).href;
const ASSETS = [
  'manifest.webmanifest',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png'
].map(p => new URL(p, SCOPE).href);

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    /* Baixa o HTML novo ignorando o cache HTTP e confere se é mesmo a versão pedida. */
    const res = await fetch(INDEX, { cache: 'reload', credentials: 'omit' });
    if (!res.ok) throw new Error('index.html HTTP ' + res.status);
    const html = await res.clone().text();
    if (V !== 'dev' && !html.includes('name="estante-app-version" content="' + V + '"')) {
      throw new Error('index.html não é a versão ' + V);
    }
    await cache.put(INDEX, res);
    await Promise.all(ASSETS.map(async u => {
      try {
        const r = await fetch(u, { cache: 'reload', credentials: 'omit' });
        if (r.ok) await cache.put(u, r);
      } catch (_) { /* ícone/manifest ausente não impede o uso offline */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;
  /* Arquivo de versão: sempre rede (o app trata a falha offline). */
  if (url.pathname.endsWith('/estante-version.json')) return;

  /* Manifest (nome e ícone do app): rede primeiro, para mudanças chegarem sem trocar a versão. */
  if (url.pathname.endsWith('/manifest.webmanifest')) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
        return res;
      } catch (_) {
        const cached = await caches.match(req, { cacheName: CACHE });
        return cached || Response.error();
      }
    })());
    return;
  }

  /* Abrir o app: serve o HTML do cache, mesmo com ?estante_v= ou ?source=pwa. */
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cached = await caches.match(INDEX, { cacheName: CACHE });
      if (cached) return cached;
      try { return await fetch(req); }
      catch (_) { return new Response('Estante de Partituras: abra uma vez com internet para instalar o modo offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }

  /* Demais arquivos do app: cache primeiro, rede como reserva. */
  e.respondWith((async () => {
    const cached = await caches.match(req, { cacheName: CACHE });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    } catch (_) { return Response.error(); }
  })());
});
