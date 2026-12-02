// Service worker mínimo: permite instalar o painel como app. Não guarda dados de clientes
// em cache; tudo vem sempre da rede (sem risco de dado antigo ou exposto no aparelho).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
