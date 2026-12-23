self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function show(title, body, tag, url, pingSound) {
  return self.registration
    .showNotification(title, {
      body: body ?? "",
      tag: tag ?? "komsudan",
      icon: "/icon",
      badge: "/icon",
      data: { url: url || "/" },
      vibrate: [70, 40, 70],
      silent: false,
    })
    .then(() => {
      if (!pingSound) return;
      return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) client.postMessage({ type: "notice-sound" });
      });
    });
}

self.addEventListener("push", (event) => {
  let payload = { title: "Komşudan", body: "", tag: "komsudan", url: "/" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    payload.body = event.data ? event.data.text() : "";
  }
  event.waitUntil(show(payload.title, payload.body, payload.tag, payload.url, true));
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "notify" || typeof data.title !== "string") return;
  event.waitUntil(show(data.title, data.body, data.tag, data.url, false));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate?.(target);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    }),
  );
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
});
