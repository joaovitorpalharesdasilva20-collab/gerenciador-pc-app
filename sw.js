/* Guarda o painel no aparelho para abrir rápido e funcionar mesmo com internet ruim */
const VERSAO = 'gpc-2.23.0';
const ARQUIVOS = [
  './', 'index.html', 'app.css', 'hig_componentes.css', 'waves_layout.css',
  'app.js', 'painel_agendador.js', 'painel_hw_gestos.js', 'painel_setup_relatorio.js', 'painel_ponte_diag.js', 'painel_webcam_estudio.js',
  'conexao.js', 'voz.js', 'trava.js',
  'icones.js', 'tema.js', 'nexus.js', 'tela_webrtc.js', 'financas.js',
  'hardware2d.js', 'hardware3d.js', 'lib/paho-mqtt.js',
  'manifest.webmanifest', 'favicon.ico', 'img/icone.svg', 'img/icone-192.png',
  'img/icone-512.png', 'img/apple-touch-icon.png', 'img/badge.png', 'video/nexus_orb_poster.jpg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.includes('/atualizacao/') || url.pathname.includes('/firmware/') || (url.pathname.includes('/video/') && !url.pathname.includes('nexus_orb'))) return;
  const ehNavegacao = e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');
  if (ehNavegacao) {
    // HTML: rede primeiro para sempre pegar novas versões ?v=..., cache se sem internet
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
    return;
  }
  // Assets estáticos (.js, .css, imagens, fontes): stale-while-revalidate (abre instantâneo no 4G!)
  e.respondWith(caches.open(VERSAO).then(cache => cache.match(e.request).then(cached => {
    const rede = fetch(e.request).then(r => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    }).catch(() => cached || caches.match(e.request, { ignoreSearch: true }));
    return cached || rede;
  })));
});

/* Avisos no celular (Web Push), mesmo com o app fechado */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { texto: e.data ? e.data.text() : '' }; }
  const titulo = d.titulo || 'NOPC';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: (d.pc ? d.pc + ': ' : '') + (d.texto || ''),
    icon: 'img/icone-192.png', badge: 'img/badge.png', tag: d.tag || 'gpc', renotify: true,
    data: { url: d.url || './' }, timestamp: d.ts ? d.ts * 1000 : Date.now()
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(janelas => {
    for (const j of janelas) if (j.url.startsWith(self.registration.scope)) { if ('navigate' in j) j.navigate(alvo); return j.focus(); }
    return clients.openWindow(alvo);
  }));
});

