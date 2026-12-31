// Recebe as notificações do Conversas, mesmo com o app fechado. Não guarda nada nem mexe nas páginas.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let a = {};
  try { a = e.data.json(); } catch {}
  // Sempre mostra: o iPhone corta os avisos de quem recebe e não mostra.
  e.waitUntil(self.registration.showNotification(a.titulo || 'Conversas', {
    body: a.texto || 'Toque para abrir.', tag: a.tag || 'aviso', renotify: true, icon: 'icone-192.png', lang: 'pt-BR', data: { conversa: a.conversa || '' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const conversa = e.notification.data?.conversa || '';
  e.waitUntil((async () => {
    const [janela] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!janela) return self.clients.openWindow('/conversas/' + (conversa ? '#' + encodeURIComponent(conversa) : ''));
    await janela.focus().catch(() => {});
    if (conversa) janela.postMessage({ abrir: conversa });
  })());
});
