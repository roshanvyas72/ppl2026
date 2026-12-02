/* PPL-2026 Firebase Cloud Messaging service worker.
   Copy the same public Firebase Web App config used in app.js into this object.
   Never put a Firebase service-account private key in this file. */
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

const firebaseConfig = {
  apiKey: "REPLACE_WITH_FIREBASE_WEB_API_KEY",
  authDomain: "REPLACE_WITH_FIREBASE_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_FIREBASE_PROJECT_ID",
  storageBucket: "REPLACE_WITH_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "REPLACE_WITH_FIREBASE_MESSAGING_SENDER_ID",
  appId: "REPLACE_WITH_FIREBASE_APP_ID"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload?.data?.title || payload?.notification?.title || "PPL-2026";
  const body = payload?.data?.body || payload?.notification?.body || "A new tournament update is available.";
  const url = payload?.data?.url || "https://ppl2026.pages.dev/";
  const tag = payload?.data?.tag || "ppl-2026-update";
  return self.registration.showNotification(title, {
    body,
    icon: "/assets/ppl-2026-logo.webp",
    badge: "/assets/ppl-2026-logo.webp",
    tag,
    data: { url }
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "https://ppl2026.pages.dev/";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        if ("navigate" in client) await client.navigate(targetUrl);
        return await client.focus();
      }
    }
    return await self.clients.openWindow(targetUrl);
  })());
});
