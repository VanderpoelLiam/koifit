// KoiFit Service Worker
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

// iOS revokes the subscription if a push shows no notification
self.addEventListener("push", (event) => {
  event.waitUntil(showRestComplete());
});

// A tag could replace the last alert silently, so close that one afterwards
async function showRestComplete() {
  const previous = await self.registration.getNotifications();
  await self.registration.showNotification("Rest complete", {
    body: "Time for the next set.",
    icon: "/assets/images/icon-192.png",
  });
  previous.forEach((notification) => notification.close());
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window" }).then(([client]) =>
      client ? client.focus() : clients.openWindow("/")
    )
  );
});
