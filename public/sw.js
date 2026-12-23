/* AURUM Terminal Service Worker — PWA & Background Push Notifications */

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "AURUM · XAU/USD",
    body: "Pembaruan peluang trading tersedia.",
    url: "/trade",
    kind: "SIGNAL",
    tag: "aurum-signal",
    image: undefined,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text();
    }
  }

  const isSignal = payload.kind === "SIGNAL";

  // Distinct tactile vibration patterns:
  // - Signal: unmistakable double-accent pulse (long-short-long)
  // - Position update (BE+/SL+/TP): gentle single chime pulse
  const vibratePattern = isSignal
    ? [240, 110, 140, 110, 280]
    : [140, 80, 160];

  const options = {
    body: payload.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: payload.image || undefined,
    tag: payload.tag || "aurum-alert",
    renotify: true,
    requireInteraction: isSignal,
    vibrate: vibratePattern,
    data: {
      url: payload.url || "/trade",
      kind: payload.kind || "SIGNAL",
    },
    actions: [
      {
        action: "open_plan",
        title: "Buka Rencana",
      },
    ],
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, options).then(async () => {
      // Also notify any open foreground client tabs so the Apple-style floating pill + custom audio play immediately
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({
          type: "AURUM_PUSH_RECEIVED",
          payload,
        });
      }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/trade";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ("focus" in client) {
            client.navigate(targetUrl).catch(() => {});
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
