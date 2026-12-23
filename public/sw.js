self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

async function soundsOn() {
  try {
    const cache = await caches.open("komsu-sound");
    const res = await cache.match("/sound-pref");
    if (!res) return true;
    return (await res.text()) !== "0";
  } catch {
    return true;
  }
}

async function show(title, body, tag, url, pingSound) {
  const on = await soundsOn();
  await self.registration.showNotification(title, {
    body: body ?? "",
    tag: tag ?? "komsudan",
    icon: "/icon",
    badge: "/icon",
    data: { url: url || "/" },
    vibrate: on ? [70, 40, 70] : [],
    silent: !on,
  });
  if (!pingSound || !on) return;
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: "notice-sound" });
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
  if (data?.type === "sound-pref") {
    event.waitUntil(
      caches.open("komsu-sound").then((cache) => cache.put("/sound-pref", new Response(data.on ? "1" : "0"))),
    );
    return;
  }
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
