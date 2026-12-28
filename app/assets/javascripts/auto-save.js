/**
 * Saves changes to one URL, keeping them on the phone until the server has them
 */

const PREFIX = "koifit_unsaved:";
const RETRY_MS = 5000;
const TIMEOUT_MS = 8000;

export class AutoSave {
  static all = [];

  constructor(url) {
    this.url = url;
    this.unsaved = JSON.parse(localStorage.getItem(PREFIX + url));
    this.failed = false;
    AutoSave.all.push(this);
  }

  /**
   * Save after a delay, so typing doesn't send every key
   */
  change(data, delay = 0) {
    this.unsaved = { ...this.unsaved, ...data };
    localStorage.setItem(PREFIX + this.url, JSON.stringify(this.unsaved));
    this.saveIn(delay);
  }

  saveIn(delay) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), delay);
  }

  /**
   * Resolves to whether everything is saved
   */
  save() {
    clearTimeout(this.timer);
    this.saving ??= this.sendUnsaved().finally(() => (this.saving = null));
    return this.saving;
  }

  async sendUnsaved() {
    while (this.unsaved) {
      const data = this.unsaved;
      try {
        const response = await this.send(data);
        // A finished workout can't change, so go home instead
        if (response.status === 409) location.replace("/");
        else if (!response.ok) throw new Error(response.statusText);
      } catch (error) {
        console.error("Saving failed:", error);
        this.setFailed(true);
        this.saveIn(RETRY_MS);
        return false;
      }
      // Anything changed while sending goes round again
      if (this.unsaved === data) {
        this.unsaved = null;
        localStorage.removeItem(PREFIX + this.url);
      }
    }
    this.setFailed(false);
    return true;
  }

  send(data) {
    return fetch(this.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  setFailed(failed) {
    this.failed = failed;
    document.getElementById("unsaved-message").hidden = !AutoSave.all.some(
      (saver) => saver.failed,
    );
  }

  static async saveAll() {
    const saved = await Promise.all(AutoSave.all.map((saver) => saver.save()));
    return saved.every(Boolean);
  }

  /**
   * Drop what is left of workouts that were discarded
   */
  static forgetOtherSessions(sessionId) {
    Object.keys(localStorage)
      .filter(
        (key) =>
          key.startsWith(`${PREFIX}/sessions/`) &&
          !key.startsWith(`${PREFIX}/sessions/${sessionId}/`),
      )
      .forEach((key) => localStorage.removeItem(key));
  }
}

window.addEventListener("online", () => AutoSave.saveAll());

document.addEventListener("visibilitychange", () => AutoSave.saveAll());

// A save already under way may hold older data, so send the latest regardless
window.addEventListener("pagehide", () => {
  AutoSave.all
    .filter((saver) => saver.unsaved)
    .forEach((saver) => saver.send(saver.unsaved).catch(() => {}));
});
