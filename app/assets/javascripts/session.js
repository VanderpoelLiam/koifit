/**
 * Session management and auto-save coordination
 */
import { AutoSave } from "./auto-save.js";
import { Reorder } from "./reorder.js";

class RestTimer {
  static STORAGE_KEY = "koifit_rest_timer";

  constructor() {
    this.timerElement = document.getElementById("rest-timer");
    this.timeDisplay = document.getElementById("timer-time");
    this.headerTimerDisplay = document.getElementById("header-rest-timer");
    this.headerTimerTime = document.getElementById("header-rest-timer-time");
    this.headerSkipButton = document.getElementById("header-rest-timer-skip");
    this.skipButton = document.getElementById("timer-skip");
    this.intervalId = null;
    this.remainingSeconds = 0;
    this.totalSeconds = 0;
    this.endTime = null;

    if (this.skipButton) {
      this.skipButton.addEventListener("click", () => this.stop());
    }

    if (this.headerSkipButton) {
      this.headerSkipButton.addEventListener("click", () => this.stop());
    }

    // Request notification permission on first interaction
    this.requestNotificationPermission();

    // Handle visibility changes (app switching on mobile)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        this.handleVisibilityReturn();
      }
    });

    // Resume timer if one was active
    this.resumeFromStorage();
  }

  // Request notification permission (for PWA)
  async requestNotificationPermissionPWA() {
    if (!("Notification" in window)) return;

    if (Notification.permission === "default") {
      const permission = await Notification.requestPermission();
      console.log("Notification permission:", permission);
    }
  }

  // Send timer to Service Worker for background notifications
  startServiceWorkerTimer(seconds) {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: "START_TIMER",
        data: { seconds }
      });
      console.log("Timer sent to Service Worker");
    }
  }

  stopServiceWorkerTimer() {
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: "STOP_TIMER"
      });
    }
  }

  requestNotificationPermission() {
    if ("Notification" in window && Notification.permission === "default") {
      // Request on first user interaction
      const requestOnInteraction = () => {
        Notification.requestPermission();
        document.removeEventListener("click", requestOnInteraction);
      };
      document.addEventListener("click", requestOnInteraction, { once: true });
    }
  }

  handleVisibilityReturn() {
    // When user returns to the page, check if timer should still be running
    const stored = localStorage.getItem(RestTimer.STORAGE_KEY);
    if (!stored) return;

    try {
      const { endTime } = JSON.parse(stored);
      const remaining = Math.ceil((endTime - Date.now()) / 1000);

      if (remaining <= 0) {
        // Timer finished while away
        this.complete();
      } else {
        // Update display with correct remaining time
        this.remainingSeconds = remaining;
        this.updateDisplay();
      }
    } catch (e) {
      // Ignore errors
    }
  }

  start(seconds) {
    // Request notification permission on first timer start
    this.requestNotificationPermissionPWA();

    this.stop(); // Clear any existing timer

    // Store the end time so we can resume after navigation
    const endTime = Date.now() + seconds * 1000;
    localStorage.setItem(RestTimer.STORAGE_KEY, JSON.stringify({ endTime }));

    // Also start timer in Service Worker for background notifications
    this.startServiceWorkerTimer(seconds);

    this.remainingSeconds = seconds;
    this.totalSeconds = seconds;
    if (this.timerElement) {
      this.timerElement.hidden = true; // Hide floating timer, use header instead
    }
    if (this.headerTimerDisplay) {
      this.headerTimerDisplay.hidden = false;
    }
    this.updateDisplay();

    this.intervalId = setInterval(() => {
      this.tick();
    }, 1000);
  }

  resumeFromStorage() {
    const stored = localStorage.getItem(RestTimer.STORAGE_KEY);
    if (!stored) return;

    try {
      const { endTime } = JSON.parse(stored);
      const remaining = Math.ceil((endTime - Date.now()) / 1000);

      if (remaining > 0) {
        this.remainingSeconds = remaining;
        if (this.timerElement) {
          this.timerElement.hidden = true; // Hide floating timer
        }
        if (this.headerTimerDisplay) {
          this.headerTimerDisplay.hidden = false;
        }
        this.updateDisplay();

        this.intervalId = setInterval(() => {
          this.tick();
        }, 1000);
      } else if (remaining > -3) {
        // Timer just finished while away - show completion briefly
        this.showComplete();
      } else {
        // Timer finished a while ago - clean up
        localStorage.removeItem(RestTimer.STORAGE_KEY);
      }
    } catch (e) {
      localStorage.removeItem(RestTimer.STORAGE_KEY);
    }
  }

  tick() {
    this.remainingSeconds--;
    this.updateDisplay();

    if (this.remainingSeconds <= 0) {
      this.complete();
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    localStorage.removeItem(RestTimer.STORAGE_KEY);
    this.stopServiceWorkerTimer();
    if (this.timerElement) {
      this.timerElement.hidden = true;
      this.timerElement.classList.remove("rest-timer--complete");
    }
    if (this.headerTimerDisplay) {
      this.headerTimerDisplay.hidden = true;
    }
  }

  complete() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    localStorage.removeItem(RestTimer.STORAGE_KEY);
    this.showComplete();
  }

  showComplete() {
    if (this.headerTimerTime) {
      this.headerTimerTime.textContent = "Done!";
    }
    if (this.timeDisplay) {
      this.timeDisplay.textContent = "Done!";
    }

    // Play sound
    this.playBeep();

    // Vibrate if supported
    if (navigator.vibrate) {
      navigator.vibrate([200, 100, 200]);
    }

    // Show notification (works even if app is in background on some devices)
    this.showNotification();

    // Auto-hide after 3 seconds
    setTimeout(() => this.stop(), 3000);
  }

  playBeep() {
    if (!this.audioContext || !this.audioUnlocked) {
      console.log("Audio not unlocked, cannot play beep");
      return;
    }

    try {
      // Resume context if it got suspended
      if (this.audioContext.state === "suspended") {
        this.audioContext.resume();
      }

      const playTone = (startTime, frequency, duration) => {
        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        oscillator.frequency.value = frequency;
        oscillator.type = "sine";

        // Fade in and out to avoid clicks
        gainNode.gain.setValueAtTime(0, startTime);
        gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.01);
        gainNode.gain.linearRampToValueAtTime(0, startTime + duration);

        oscillator.start(startTime);
        oscillator.stop(startTime + duration);
      };

      const now = this.audioContext.currentTime;
      playTone(now, 880, 0.15);        // A5 - first beep
      playTone(now + 0.2, 880, 0.15);  // A5 - second beep
      playTone(now + 0.4, 1108, 0.25); // C#6 - higher final beep
    } catch (e) {
      console.log("Audio playback error:", e);
    }
  }

  showNotification() {
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const notification = new Notification("Rest Complete", {
          icon: "/assets/images/logo-icon.svg",
          tag: "rest-timer", // Replaces existing notification
          requireInteraction: false,
          silent: false, // Allow sound
        });

        // Auto-close notification after 5 seconds
        setTimeout(() => notification.close(), 5000);

        // Focus window when notification clicked
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch (e) {
        // Notifications not supported in this context
      }
    }
  }

  updateDisplay() {
    const mins = Math.floor(this.remainingSeconds / 60);
    const secs = this.remainingSeconds % 60;
    const timeText = `${mins}:${secs.toString().padStart(2, "0")}`;
    if (this.timeDisplay) {
      this.timeDisplay.textContent = timeText;
    }
    if (this.headerTimerTime) {
      this.headerTimerTime.textContent = timeText;
    }
  }
}

class SessionManager {
  constructor() {
    this.sessionId = this.getSessionId();
    this.autoSavers = new Map();
    this.restTimer = new RestTimer();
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
  }

  setupDescriptions() {
    const descriptions = [
      ...document.querySelectorAll(".exercise-card__notes"),
    ];

    const saved = {};
    this.saveDescriptions = [];

    descriptions.forEach((el) => {
      const exerciseId = el.dataset.exerciseId;
      saved[exerciseId] = el.innerText.trim();
      let timer;

      const save = async () => {
        clearTimeout(timer);
        const notes = el.innerText.trim();
        const previous = saved[exerciseId];
        if (notes === previous) return;
        saved[exerciseId] = notes;
        try {
          const response = await fetch(`/exercises/${exerciseId}/notes`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notes }),
            keepalive: true,
          });
          if (!response.ok) throw new Error(response.statusText);
        } catch (error) {
          saved[exerciseId] = previous;
          console.error("Saving description failed:", error);
        }
      };

      el.addEventListener("input", () => {
        // Browsers leave a line break behind, which would hide the placeholder
        if (!el.innerText.trim()) el.textContent = "";

        // Heavy and back off cards share one description
        descriptions.forEach((other) => {
          if (other !== el && other.dataset.exerciseId === exerciseId) {
            other.textContent = el.innerText.trim();
          }
        });

        clearTimeout(timer);
        timer = setTimeout(save, 1000);
      });
      el.addEventListener("blur", save);
      this.saveDescriptions.push(save);
      window.addEventListener("pagehide", save);
    });
  }

  setupSwapSelects() {
    // The exercise title is a select; picking a different exercise submits
    // straight away so there is no separate confirm button to tap.
    document
      .querySelectorAll(".exercise-card__title-select")
      .forEach((select) => {
        select.addEventListener("change", () => {
          select.form.submit();
        });
      });
  }

  setupExerciseCard(card, sessionExerciseId) {
    const autoSave = new AutoSave(this.sessionId, sessionExerciseId);

    // Adding or dropping a set reloads the page, so flush anything still
    // sitting in the debounce first rather than losing it.
    card.querySelectorAll(".set-add__form").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          await Promise.all(this.saveDescriptions.map((save) => save()));
          await autoSave.saveImmediate(this.collectExerciseData(card, false));
        } catch (error) {
          console.error("Save before set change failed:", error);
        }
        form.submit();
      });
    });

    // Setup weight/reps inputs (debounced 1s)
    const weightInputs = card.querySelectorAll(".set-weight");
    const repsInputs = card.querySelectorAll(".set-reps");

    [...weightInputs, ...repsInputs].forEach((input) => {
      input.addEventListener("input", () => {
        autoSave.saveDebounced("sets", () => this.collectExerciseData(card, false), 1000);
      });
    });

    // Setup notes textarea (debounced 2s)
    const notesTextarea = card.querySelector(".exercise-notes");
    if (notesTextarea) {
      notesTextarea.addEventListener("input", () => {
        autoSave.saveDebounced("notes", () => this.collectExerciseData(card, false), 2000);
      });
    }

    // Timer config for this exercise
    const restSeconds = parseInt(card.dataset.restSeconds) || 0;
    const hasDropset = card.dataset.hasDropset === "1";
    const workingSetsCount = parseInt(card.dataset.workingSets) || 0;

    // Setup warmup checkbox (start timer after warmups)
    const warmupCheckbox = card.querySelector(".warmup-done");
    if (warmupCheckbox) {
      warmupCheckbox.addEventListener("change", () => {
        // Start rest timer when warmups are done (rest before first working set)
        if (warmupCheckbox.checked && restSeconds > 0) {
          this.restTimer.start(restSeconds);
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
        autoSave.saveImmediate(data);

        // Start rest timer when checking a set as done
        if (checkbox.checked && restSeconds > 0) {
          const setNumber = parseInt(checkbox.dataset.setNumber);
          const isLastSet = setNumber === workingSetsCount;

          // No rest after the last set, unless the next card continues the exercise (heavy, then back off)
          if (isLastSet && (hasDropset || !this.nextCardContinues(card))) {
            return;
          }

          this.restTimer.start(restSeconds);
        }
      });
    });

    // Setup dropset checkbox (immediate, no timer - exercise is done)
    const dropsetCheckbox = card.querySelector(".dropset-done");
    if (dropsetCheckbox) {
      dropsetCheckbox.addEventListener("change", () => {
        const data = this.collectExerciseData(card, false);
        autoSave.saveImmediate(data);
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
        autoSave.saveImmediate(data);
      });
    });

    this.autoSavers.set(sessionExerciseId, autoSave);
  }

  nextCardContinues(card) {
    const exerciseId = (c) =>
      c?.querySelector(".exercise-card__title-select")?.value;
    return exerciseId(card) === exerciseId(card.nextElementSibling);
  }

  collectExerciseData(card, includeEffortTag = false) {
    const sessionExerciseId = parseInt(card.dataset.sessionExerciseId);
    const data = {
      sets: [],
    };

    // Collect notes
    const notesTextarea = card.querySelector(".exercise-notes");
    if (notesTextarea) {
      data.notes = notesTextarea.value.trim() || null;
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

        // Only include sets that have been started (weight or reps entered)
        if (weight > 0 || reps > 0 || isDone) {
          data.sets.push({
            set_number: setNumber,
            weight_kg: weight,
            reps: reps,
            is_done: isDone,
          });
        }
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

      // Save all exercise data one final time
      const exerciseCards = document.querySelectorAll(".exercise-card");
      const savePromises = [];

      for (const card of exerciseCards) {
        const sessionExerciseId = parseInt(
          card.dataset.sessionExerciseId
        );
        const autoSave = this.autoSavers.get(sessionExerciseId);
        if (autoSave) {
          // Include effort_tag when finishing (final save should include all data)
          const data = this.collectExerciseData(card, true);
          // Only save if there are completed sets
          const hasCompletedSets = data.sets.some((s) => s.is_done === 1);
          if (hasCompletedSets) {
            savePromises.push(autoSave.saveImmediate(data));
          }
        }
      }

      // Wait for all saves to complete
      await Promise.all(savePromises);

      // Stop the rest timer
      this.restTimer.stop();

      // Finish session
      try {
        finishButton.disabled = true;
        finishButton.textContent = "Finishing...";

        const response = await fetch(
          `/sessions/${this.sessionId}/finish`,
          {
            method: "POST",
          }
        );

        if (!response.ok) {
          throw new Error(`Finish failed: ${response.statusText}`);
        }

        const result = await response.json();
        window.location.href = result.redirect || "/";
      } catch (error) {
        console.error("Finish error:", error);
        alert("Error finishing. Try again.");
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

        const result = await response.json();
        window.location.href = result.redirect || "/";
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
