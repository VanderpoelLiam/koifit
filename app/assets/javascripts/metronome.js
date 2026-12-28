const BEEP_HZ = 880;
const BEEP_SECONDS = 0.1;
const FADE_SECONDS = 0.01;
const VOLUME = 0.5;

/**
 * Beeps once a second until tapped again
 */
class Metronome {
  constructor(button) {
    this.button = button;
    this.source = null;
    this.wakeLock = null;

    button.addEventListener("click", () =>
      this.source ? this.stop() : this.start(),
    );
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.stop();
    });
  }

  start() {
    this.audioContext ??= new AudioContext();
    this.audioContext.resume();

    // Looping one second of sound keeps better time than a timer
    this.source = this.audioContext.createBufferSource();
    this.source.buffer = this.createSecond();
    this.source.loop = true;
    this.source.connect(this.audioContext.destination);
    this.source.start();

    this.button.setAttribute("aria-pressed", "true");
    this.keepScreenOn();
  }

  stop() {
    this.source?.stop();
    this.source = null;
    this.button.setAttribute("aria-pressed", "false");
    this.wakeLock?.release();
    this.wakeLock = null;
  }

  createSecond() {
    const rate = this.audioContext.sampleRate;
    const buffer = this.audioContext.createBuffer(1, rate, rate);
    const samples = buffer.getChannelData(0);

    for (let i = 0; i < BEEP_SECONDS * rate; i++) {
      const time = i / rate;
      const fade = Math.min(
        1,
        time / FADE_SECONDS,
        (BEEP_SECONDS - time) / FADE_SECONDS,
      );
      samples[i] = Math.sin(2 * Math.PI * BEEP_HZ * time) * fade * VOLUME;
    }
    return buffer;
  }

  async keepScreenOn() {
    const source = this.source;
    try {
      const wakeLock = await navigator.wakeLock.request("screen");
      if (this.source === source) this.wakeLock = wakeLock;
      else wakeLock.release();
    } catch (error) {
      console.warn("Screen may lock:", error);
    }
  }
}

new Metronome(document.getElementById("metronome"));
