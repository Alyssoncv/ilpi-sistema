// Service worker: guarda o app no celular para abrir mesmo sem internet.
// Os dados (tarefas e registros) ficam no IndexedDB, controlados pelo próprio app.
const VERSAO = "ilpi-v2";
const ESTATICOS = `${VERSAO}-estaticos`;
const PAGINAS = `${VERSAO}-paginas`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(PAGINAS).then((c) => c.addAll(["/offline"]).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((nomes) =>
      Promise.all(nomes.filter((n) => !n.startsWith(VERSAO)).map((n) => caches.delete(n))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase e outros: sempre pela rede

  // Arquivos do build têm nome com hash: podem vir do cache.
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg") {
    e.respondWith(
      caches.match(req).then(
        (c) =>
          c ||
          fetch(req).then((r) => {
            const copia = r.clone();
            caches.open(ESTATICOS).then((cache) => cache.put(req, copia));
            return r;
          }),
      ),
    );
    return;
  }

  // Páginas: tenta a rede; sem conexão, usa a última versão guardada.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok && !r.redirected) {
            const copia = r.clone();
            caches.open(PAGINAS).then((cache) => cache.put(url.pathname, copia));
          }
          return r;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match("/offline"))),
    );
  }
});

// Alertas no celular: o servidor manda a tarefa e o horário.
self.addEventListener("push", (e) => {
  let dados = {};
  try {
    dados = e.data ? e.data.json() : {};
  } catch {
    dados = { titulo: "ILPI", corpo: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(dados.titulo || "Tarefa", {
      body: dados.corpo || "",
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: dados.tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url: dados.url || "/tarefas" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || "/tarefas", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abertas) => {
      for (const c of abertas) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.navigate(destino).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
