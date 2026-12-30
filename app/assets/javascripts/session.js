/**
 * Session management and auto-save coordination
 */
import { AutoSave } from "./auto-save.js";
import { Reorder } from "./reorder.js";

class RestTimer {
  static STORAGE_KEY = "koifit_rest_timer";
  // The server sends the push early, so an open app cancels it before that
  static CANCEL_SECONDS = 3;

  constructor(sessionId) {
    this.sessionId = sessionId;
    this.display = document.getElementById("header-rest-timer");
    this.time = document.getElementById("header-rest-timer-time");
    this.intervalId = null;
    this.hideId = null;
    this.pushQueue = Promise.resolve();
    this.subscription = null;
    this.pushCancelled = false;

    navigator.serviceWorker?.ready.then((registration) => {
      this.registration = registration;
    });

    document
      .getElementById("header-rest-timer-skip")
      ?.addEventListener("click", () => this.stop());

    // Browsers only allow sound after a tap
    document.addEventListener("click", () => {
      this.audioContext ??= new AudioContext();
      this.audioContext.resume();
    });

    // Timers pause while the app is in the background
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.intervalId) {
        this.tick();
      } else if (this.pushCancelled && this.stored) {
        // Left in the last seconds, so the push is needed after all
        this.pushCancelled = false;
        this.sendStart(this.stored.endTime, this.subscription);
      }
    });

    this.resumeFromStorage();
  }

  get stored() {
    return JSON.parse(localStorage.getItem(RestTimer.STORAGE_KEY));
  }

  start(seconds, startedBy) {
    const endTime = Date.now() + seconds * 1000;
    localStorage.setItem(
      RestTimer.STORAGE_KEY,
      JSON.stringify({ endTime, startedBy, sessionId: this.sessionId }),
    );
    this.schedulePush(endTime);
    this.run();
  }

  // Unticking an older set leaves the current rest alone
  stopIfStartedBy(startedBy) {
    if (this.stored?.startedBy === startedBy) this.stop();
  }

  resumeFromStorage() {
    const stored = this.stored;
    if (!stored) return;
    if (stored.sessionId === this.sessionId) {
      this.run();
    } else {
      this.stop();
    }
  }

  run() {
    clearInterval(this.intervalId);
    clearTimeout(this.hideId);
    this.display.hidden = false;
    this.pushCancelled = false;
    this.intervalId = setInterval(() => this.tick(), 250);
    this.tick();
  }

  tick() {
    const stored = this.stored;
    if (!stored) return this.hide();

    const remaining = Math.ceil((stored.endTime - Date.now()) / 1000);
    const visible = document.visibilityState === "visible";
    if (remaining > 0) {
      if (
        visible &&
        remaining <= RestTimer.CANCEL_SECONDS &&
        this.subscription &&
        !this.pushCancelled
      ) {
        this.pushCancelled = true;
        this.cancelPush();
      }
      const seconds = String(remaining % 60).padStart(2, "0");
      this.time.textContent = `${Math.floor(remaining / 60)}:${seconds}`;
      return;
    }

    clearInterval(this.intervalId);
    this.intervalId = null;
    localStorage.removeItem(RestTimer.STORAGE_KEY);
    this.time.textContent = "Done!";
    this.hideId = setTimeout(() => this.hide(), 3000);

    if (visible) {
      this.playBeep(stored.endTime);
      this.cancelPush();
    }
  }

  hide() {
    clearInterval(this.intervalId);
    clearTimeout(this.hideId);
    this.intervalId = null;
    this.display.hidden = true;
  }

  stop() {
    localStorage.removeItem(RestTimer.STORAGE_KEY);
    this.hide();
    this.cancelPush();
  }

  cancelPush() {
    this.queuePush(() =>
      fetch("/rest-timer", { method: "DELETE", keepalive: true }),
    );
  }

  schedulePush(endTime) {
    // Must run straight from the tap, or iOS won't ask for permission
    const subscribing = this.registration?.pushManager?.subscribe({
      userVisibleOnly: true,
      applicationServerKey: this.display.dataset.pushKey,
    });
    if (!subscribing) return;

    // Queued only once subscribed, so a slow subscription can't hold up a stop
    subscribing.then(
      (subscription) => {
        this.subscription = subscription;
        this.sendStart(endTime, subscription);
      },
      (error) => console.error("Rest notification error:", error),
    );
  }

  sendStart(endTime, subscription) {
    this.queuePush(async () => {
      const seconds = (endTime - Date.now()) / 1000;
      if (this.stored?.endTime !== endTime || seconds < 0) return;

      const response = await fetch("/rest-timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seconds, subscription }),
        keepalive: true,
      });
      if (!response.ok) throw new Error(response.statusText);
    });
  }

  // One at a time, so a stop can't overtake its start
  queuePush(send) {
    this.pushQueue = this.pushQueue.then(send).catch((error) => {
      console.error("Rest notification error:", error);
    });
  }

  async playBeep(endTime) {
    if (!this.audioContext) return;
    // iOS can hold this until the next tap
    await this.audioContext.resume();
    // Any later, the notification already told you
    if (Date.now() - endTime > 1000) return;

    const playTone = (delay, frequency, duration) => {
      const startTime = this.audioContext.currentTime + delay;
      const oscillator = this.audioContext.createOscillator();
      const gainNode = this.audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(this.audioContext.destination);
      oscillator.frequency.value = frequency;

      // Fade in and out to avoid clicks
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
      gainNode.gain.linearRampToValueAtTime(0, startTime + duration);

      oscillator.start(startTime);
      oscillator.stop(startTime + duration);
    };

    playTone(0, 880, 0.15);
    playTone(0.2, 880, 0.15);
    playTone(0.4, 1108, 0.25);
  }
}

/**
 * Remembers warmup ticks on the phone for the current workout
 */
class Warmups {
  static STORAGE_KEY = "koifit_warmups";

  constructor(sessionId) {
    this.sessionId = sessionId;
    const stored = JSON.parse(localStorage.getItem(Warmups.STORAGE_KEY));
    this.done = new Set(stored?.sessionId === sessionId ? stored.done : []);
  }

  set(sessionExerciseId, isDone) {
    this.done[isDone ? "add" : "delete"](sessionExerciseId);
    localStorage.setItem(
      Warmups.STORAGE_KEY,
      JSON.stringify({ sessionId: this.sessionId, done: [...this.done] }),
    );
  }
}

class SessionManager {
  constructor() {
    this.sessionId = this.getSessionId();
    this.restTimer = new RestTimer(this.sessionId);
    this.warmups = new Warmups(this.sessionId);
    this.finalSaves = [];
    this.init();
  }

  getSessionId() {
    // Extract session ID from URL
    const match = window.location.pathname.match(/\/sessions\/(\d+)/);
    return match ? parseInt(match[1]) : null;
  }

  init() {
    if (!this.sessionId) {
      return;
    }

    AutoSave.forgetOtherSessions(this.sessionId);

    // Initialize auto-savers for each exercise card
    const exerciseCards = document.querySelectorAll(".exercise-card");
    exerciseCards.forEach((card) => {
      const sessionExerciseId = parseInt(
        card.dataset.sessionExerciseId
      );
      if (sessionExerciseId) {
        this.setupExerciseCard(card, sessionExerciseId);
      }
    });

    // Setup finish workout button
    this.setupFinishButton();

    // Setup per-session exercise swap
    this.setupSwapSelects();

    this.setupDescriptions();

    new Reorder();

    // Send anything an earlier visit could not
    AutoSave.saveAll();
  }

  setupDescriptions() {
    const descriptions = [
      ...document.querySelectorAll(".exercise-card__notes"),
    ];

    const savers = {};

    descriptions.forEach((el) => {
      const exerciseId = el.dataset.exerciseId;
      const saver = (savers[exerciseId] ??= new AutoSave(
        `/exercises/${exerciseId}/notes`,
      ));
      if (saver.unsaved) el.textContent = saver.unsaved.notes;

      el.addEventListener("input", () => {
        const notes = el.innerText.trim();

        // Browsers leave a line break behind, which would hide the placeholder
        if (!notes) el.textContent = "";

        // Heavy and back off cards share one description
        descriptions.forEach((other) => {
          if (other !== el && other.dataset.exerciseId === exerciseId) {
            other.textContent = notes;
          }
        });

        saver.change({ notes }, 1000);
      });
      el.addEventListener("blur", () => saver.save());
    });
  }

  setupSwapSelects() {
    // The exercise title is a select; picking a different exercise submits
    // straight away so there is no separate confirm button to tap.
    document
      .querySelectorAll(".exercise-card__title-select")
      .forEach((select) => {
        const current = select.value;
        select.addEventListener("change", async () => {
          if (!(await this.submitAndReload(select.form))) {
            select.value = current;
          }
        });
      });
  }

  // Reloads in place, so swiping back can't reach an outdated workout
  async submitAndReload(form) {
    try {
      if (!(await AutoSave.saveAll())) throw new Error("Saving failed");
      const response = await fetch(form.getAttribute("action"), {
        method: "POST",
        body: new FormData(form),
      });
      if (!response.ok && response.status !== 409) {
        throw new Error(response.statusText);
      }
      // A finished workout redirects home
      location.reload();
      return true;
    } catch (error) {
      console.error("Change failed:", error);
      alert("No connection, so this can't be changed yet. Try again.");
      return false;
    }
  }

  setupExerciseCard(card, sessionExerciseId) {
    const autoSave = new AutoSave(
      `/sessions/${this.sessionId}/exercises/${sessionExerciseId}/save`,
    );
    if (autoSave.unsaved) this.restoreExerciseData(card, autoSave.unsaved);

    // Adding or dropping a set reloads the page, so save the shown sets first
    card.querySelectorAll(".set-add__form").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        autoSave.change(this.collectExerciseData(card, false));
        this.submitAndReload(form);
      });
    });

    const restId = (checkbox) =>
      `${sessionExerciseId}-${checkbox.dataset.setNumber ?? "warmup"}`;

    // Setup weight/reps inputs (debounced 1s)
    const weightInputs = card.querySelectorAll(".set-weight");
    const repsInputs = card.querySelectorAll(".set-reps");

    [...weightInputs, ...repsInputs].forEach((input) => {
      input.addEventListener("input", () => {
        autoSave.change(this.collectExerciseData(card, false), 1000);
      });

      // A set without both numbers can't be done
      input.addEventListener("change", () => {
        const checkbox = input.closest(".set-row").querySelector(".set-done");
        if (!input.value && checkbox.checked) {
          checkbox.checked = false;
          this.restTimer.stopIfStartedBy(restId(checkbox));
          autoSave.change(this.collectExerciseData(card, false));
        }
      });
    });

    // Setup notes textarea (debounced 2s)
    const notesTextarea = card.querySelector(".exercise-notes");
    if (notesTextarea) {
      notesTextarea.addEventListener("input", () => {
        autoSave.change(this.collectExerciseData(card, false), 2000);
      });
    }

    // Timer config for this exercise
    const restSeconds = parseInt(card.dataset.restSeconds) || 0;
    const hasDropset = card.dataset.hasDropset === "1";
    const workingSetsCount = parseInt(card.dataset.workingSets) || 0;

    // Setup warmup checkbox (start timer after warmups)
    const warmupCheckbox = card.querySelector(".warmup-done");
    if (warmupCheckbox) {
      warmupCheckbox.checked = this.warmups.done.has(sessionExerciseId);
      warmupCheckbox.addEventListener("change", () => {
        this.warmups.set(sessionExerciseId, warmupCheckbox.checked);

        // Start rest timer when warmups are done (rest before first working set)
        if (!warmupCheckbox.checked) {
          this.restTimer.stopIfStartedBy(restId(warmupCheckbox));
        } else if (restSeconds > 0) {
          this.restTimer.start(restSeconds, restId(warmupCheckbox));
        }
      });
    }

    // Setup set completion checkboxes (immediate + start timer)
    const doneCheckboxes = card.querySelectorAll(".set-done");
    doneCheckboxes.forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const row = checkbox.closest(".set-row");
        const weight = row.querySelector(".set-weight");
        const reps = row.querySelector(".set-reps");
        const missing = weight.validity.valueMissing
          ? weight
          : !reps.validity.valid && reps;
        if (checkbox.checked && missing) {
          checkbox.checked = false;
          missing.reportValidity();
          return;
        }

        const data = this.collectExerciseData(card, false);
        autoSave.change(data);

        if (!checkbox.checked) {
          this.restTimer.stopIfStartedBy(restId(checkbox));
        }

        // Start rest timer when checking a set as done
        if (checkbox.checked && restSeconds > 0) {
          const setNumber = parseInt(checkbox.dataset.setNumber);
          const isLastSet = setNumber === workingSetsCount;

          // No rest after the last set, unless the next card continues the exercise (heavy, then back off)
          if (isLastSet && (hasDropset || !this.nextCardContinues(card))) {
            return;
          }

          this.restTimer.start(restSeconds, restId(checkbox));
        }
      });
    });

    // Setup dropset checkbox (immediate, no timer - exercise is done)
    const dropsetCheckbox = card.querySelector(".dropset-done");
    if (dropsetCheckbox) {
      dropsetCheckbox.addEventListener("change", () => {
        const data = this.collectExerciseData(card, false);
        autoSave.change(data);
      });
    }

    // Setup weight change buttons (mutually exclusive, immediate)
    const weightChangeButtons = card.querySelectorAll(".weight-change__btn");
    weightChangeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const isPressed = btn.getAttribute("aria-pressed") === "true";

        // Deselect all buttons first
        weightChangeButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));

        // Toggle this button (if it wasn't pressed, press it)
        if (!isPressed) {
          btn.setAttribute("aria-pressed", "true");
        }

        const data = this.collectExerciseData(card, true);
        autoSave.change(data);
      });
    });

    this.finalSaves.push(() => {
      // Include effort_tag when finishing, only if there are completed sets
      const data = this.collectExerciseData(card, true);
      if (data.sets.some((s) => s.is_done === 1)) autoSave.change(data);
    });
  }

  nextCardContinues(card) {
    const exerciseId = (c) =>
      c?.querySelector(".exercise-card__title-select")?.value;
    return exerciseId(card) === exerciseId(card.nextElementSibling);
  }

  /**
   * Put back changes the server never got, the reverse of collectExerciseData
   */
  restoreExerciseData(card, data) {
    card.querySelector(".exercise-notes").value = data.notes ?? "";

    const dropsetCheckbox = card.querySelector(".dropset-done");
    if (dropsetCheckbox) dropsetCheckbox.checked = data.dropset_done === 1;

    if (data.effort_tag) {
      card.querySelectorAll(".weight-change__btn").forEach((btn) => {
        btn.setAttribute(
          "aria-pressed",
          String(btn.dataset.effortTag === data.effort_tag),
        );
      });
    }

    data.sets.forEach((set) => {
      const field = (name) =>
        card.querySelector(`.set-${name}[data-set-number="${set.set_number}"]`);
      if (!field("weight")) return;
      field("weight").value = set.weight_kg || set.reps ? set.weight_kg : "";
      field("reps").value = set.reps || "";
      field("done").checked = set.is_done === 1;
    });
  }

  collectExerciseData(card, includeEffortTag = false) {
    const sessionExerciseId = parseInt(card.dataset.sessionExerciseId);
    const data = {
      sets: [],
    };

    // Collect notes
    const notesTextarea = card.querySelector(".exercise-notes");
    if (notesTextarea) {
      data.notes = notesTextarea.value.trim();
    }

    // Collect dropset
    const dropsetCheckbox = card.querySelector(".dropset-done");
    if (dropsetCheckbox) {
      data.dropset_done = dropsetCheckbox.checked ? 1 : 0;
    }

    // Collect effort tag - only include when explicitly requested (user interaction)
    if (includeEffortTag) {
      const increaseBtn = card.querySelector('.weight-change__btn[data-effort-tag="increase"]');
      const decreaseBtn = card.querySelector('.weight-change__btn[data-effort-tag="decrease"]');
      if (increaseBtn?.getAttribute("aria-pressed") === "true") {
        data.effort_tag = "increase";
      } else if (decreaseBtn?.getAttribute("aria-pressed") === "true") {
        data.effort_tag = "decrease";
      } else {
        // Neither pressed = "good" (default state)
        data.effort_tag = "good";
      }
    }
    // If includeEffortTag is false, effort_tag is not included in data
    // This prevents overwriting None with "good" on weight/reps/notes changes

    // Collect sets
    const setRows = card.querySelectorAll(".set-row");
    setRows.forEach((row) => {
      const setNumber = parseInt(
        row.querySelector(".set-weight")?.dataset.setNumber
      );
      const weightInput = row.querySelector(".set-weight");
      const repsInput = row.querySelector(".set-reps");
      const doneCheckbox = row.querySelector(".set-done");

      if (setNumber && weightInput && repsInput && doneCheckbox) {
        const weight = parseFloat(weightInput.value) || 0;
        const reps = parseInt(repsInput.value) || 0;
        const isDone = doneCheckbox.checked ? 1 : 0;

        data.sets.push({
          set_number: setNumber,
          weight_kg: weight,
          reps: reps,
          is_done: isDone,
        });
      }
    });

    return data;
  }

  setupFinishButton() {
    const finishButton = document.getElementById("finish-workout");
    const modal = document.getElementById("finish-modal");
    const backdrop = document.getElementById("modal-backdrop");
    const cancelBtn = document.getElementById("modal-cancel");
    const confirmBtn = document.getElementById("modal-confirm");

    if (!finishButton || !modal) {
      return;
    }

    const showModal = () => {
      modal.classList.add("is-visible");
      backdrop.classList.add("is-visible");
      confirmBtn.focus();
    };

    const hideModal = () => {
      modal.classList.remove("is-visible");
      backdrop.classList.remove("is-visible");
      finishButton.focus();
    };

    finishButton.addEventListener("click", showModal);
    cancelBtn.addEventListener("click", hideModal);
    backdrop.addEventListener("click", hideModal);

    // Close on Escape key
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.classList.contains("is-visible")) {
        hideModal();
      }
    });

    confirmBtn.addEventListener("click", async () => {
      hideModal();

      try {
        finishButton.disabled = true;
        finishButton.textContent = "Finishing...";

        this.finalSaves.forEach((save) => save());
        if (!(await AutoSave.saveAll())) throw new Error("Saving failed");

        const response = await fetch(
          `/sessions/${this.sessionId}/finish`,
          {
            method: "POST",
          }
        );

        if (response.status === 400) {
          alert("Nothing is ticked yet. Tick a set, or discard the workout.");
          finishButton.disabled = false;
          finishButton.textContent = "Finish";
          return;
        }
        if (!response.ok) {
          throw new Error(`Finish failed: ${response.statusText}`);
        }

        this.restTimer.stop();

        const result = await response.json();
        location.replace(result.redirect || "/");
      } catch (error) {
        console.error("Finish error:", error);
        alert("Couldn't finish. Nothing is lost, try again once you have signal.");
        finishButton.disabled = false;
        finishButton.textContent = "Finish";
      }
    });

    // Setup discard button
    this.setupDiscardButton();
  }

  setupDiscardButton() {
    const discardButton = document.getElementById("discard-workout");
    const modal = document.getElementById("discard-modal");
    const backdrop = document.getElementById("modal-backdrop");
    const cancelBtn = document.getElementById("discard-cancel");
    const confirmBtn = document.getElementById("discard-confirm");

    if (!discardButton || !modal) {
      return;
    }

    const showModal = () => {
      modal.classList.add("is-visible");
      backdrop.classList.add("is-visible");
      cancelBtn.focus();
    };

    const hideModal = () => {
      modal.classList.remove("is-visible");
      backdrop.classList.remove("is-visible");
      discardButton.focus();
    };

    discardButton.addEventListener("click", showModal);
    cancelBtn.addEventListener("click", hideModal);

    confirmBtn.addEventListener("click", async () => {
      hideModal();

      // Stop the rest timer
      this.restTimer.stop();

      try {
        discardButton.disabled = true;
        discardButton.textContent = "...";

        const response = await fetch(
          `/sessions/${this.sessionId}/discard`,
          {
            method: "POST",
          }
        );

        if (!response.ok) {
          throw new Error(`Discard failed: ${response.statusText}`);
        }

        location.replace("/");
      } catch (error) {
        console.error("Discard error:", error);
        alert("Error discarding. Try again.");
        discardButton.disabled = false;
        discardButton.textContent = "Discard";
      }
    });
  }
}

// Initialize when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    new SessionManager();
  });
} else {
  new SessionManager();
}
