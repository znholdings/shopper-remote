// Shopper Remote service worker (P-15, v2.93).
//
// Two jobs, and deliberately no third:
//   1. Show a push when the laptop reports that a run has stopped and
//      needs an answer.
//   2. When it is tapped: leave a note of which one it was (B-3073: the app opens the related page), then focus or open the app.
//
// ⚠ It never answers a prompt, never caches app state (only that one short note), and never acts on the
// run. A notification is a notification.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Shopper", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Shopper needs you", {
      body: data.body || "The Buy Queue is paused until you answer.",
      tag: data.tag || "shopper-prompt",
      renotify: true,
      icon: "icon-180.png",
      badge: "icon-180.png",
      data: { url: "index.html" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const note = { tag: String(n.tag || ""), title: String(n.title || ""), body: String(n.body || ""), at: Date.now() };
  n.close();
  // B-3026: a run waiting for an answer opens on the Buy Queue (?open=run)
  // B-3089: a Prep Helper payment opens its own Gusto page (only here, inside the tap, may a phone open another site)
  const gusto = note.tag === "helper-pay" && /https:\/\/(?:[a-z0-9-]+\.)*gusto\.com\/[^\s<>"'()]*/i.exec(note.body);
  if (gusto) { event.waitUntil(self.clients.openWindow(gusto[0])); return; }
  const url = note.tag.startsWith("shopper-prompt") ? "index.html?open=run" : "index.html?open=note";
  event.waitUntil((async () => {
    try { const cache = await caches.open("shopper-note"); await cache.put("open-note.json", new Response(JSON.stringify(note))); } catch { /* still focus or open */ }
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) {
      if ("focus" in c) { try { c.postMessage({ shopperNote: note }); } catch { /* the saved copy is read on coming back */ } return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
