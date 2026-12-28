/**
 * Sends sets still waiting on the phone, so their workout can be resumed
 */
const PREFIX = "koifit_unsaved:";

async function sendLeftovers() {
  const keys = Object.keys(localStorage).filter((key) =>
    key.startsWith(`${PREFIX}/sessions/`),
  );
  let sent = false;

  for (const key of keys) {
    const response = await fetch(key.slice(PREFIX.length), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: localStorage.getItem(key),
    }).catch(() => null);

    // The workout may be finished or discarded by now
    if (response?.ok || [404, 409].includes(response?.status)) {
      localStorage.removeItem(key);
    }
    sent ||= response?.ok;
  }
  if (sent) location.reload();
}

sendLeftovers();
window.addEventListener("online", sendLeftovers);
