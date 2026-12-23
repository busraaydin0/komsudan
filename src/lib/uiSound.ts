const SOUND_KEY = "komsu_sound";

type Tone = { freq: number; at: number; dur: number; gain: number; type?: OscillatorType };

let ctx: AudioContext | null = null;
let lastNoticeAt = 0;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function soundsEnabled(store: Pick<Storage, "getItem"> | null = storage()): boolean {
  if (!store) return true;
  return store.getItem(SOUND_KEY) !== "0";
}

export function setSoundsEnabled(on: boolean, store: Pick<Storage, "setItem"> | null = storage()) {
  store?.setItem(SOUND_KEY, on ? "1" : "0");
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  return ctx;
}

export function unlockSounds() {
  const ac = audio();
  if (ac?.state === "suspended") void ac.resume();
}

function play(tones: Tone[]) {
  if (!soundsEnabled()) return;
  const ac = audio();
  if (!ac) return;
  if (ac.state === "suspended") void ac.resume();
  const now = ac.currentTime;
  for (const tone of tones) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = tone.type ?? "sine";
    osc.frequency.value = tone.freq;
    gain.gain.setValueAtTime(0.0001, now + tone.at);
    gain.gain.exponentialRampToValueAtTime(tone.gain, now + tone.at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.at + tone.dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now + tone.at);
    osc.stop(now + tone.at + tone.dur + 0.02);
  }
}

/** Düğme dokunuşu. */
export function playTap() {
  play([{ freq: 620, at: 0, dur: 0.045, gain: 0.05, type: "triangle" }]);
}

/** Klavye tuşu. */
export function playKey() {
  play([{ freq: 880, at: 0, dur: 0.03, gain: 0.035, type: "square" }]);
}

/** Sipariş bildirimi. Aynı olay hem kartta hem push'ta gelirse bir kez çalar. */
export function playNotice() {
  const now = Date.now();
  if (now - lastNoticeAt < 1200) return;
  lastNoticeAt = now;
  play([
    { freq: 740, at: 0, dur: 0.12, gain: 0.07 },
    { freq: 988, at: 0.1, dur: 0.16, gain: 0.06 },
  ]);
}
