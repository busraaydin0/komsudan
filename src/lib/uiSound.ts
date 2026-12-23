const SOUND_KEY = "komsu_sound";

export type Tone = { freq: number; at: number; dur: number; gain: number; type?: OscillatorType };

/** Uygulama içi dokunuş: kısa, telefon hoparlörünün duyacağı tık. */
export const TAP_TONES: Tone[] = [{ freq: 1240, at: 0, dur: 0.04, gain: 0.28, type: "triangle" }];

/** Klavye: daha kısa tık. */
export const KEY_TONES: Tone[] = [{ freq: 1680, at: 0, dur: 0.022, gain: 0.16, type: "sine" }];

/** Sipariş bildirimi: yükselen üç notalı çan. Tıklamadan ayrı duyulur. */
export const NOTICE_TONES: Tone[] = [
  { freq: 523, at: 0, dur: 0.16, gain: 0.34, type: "sine" },
  { freq: 659, at: 0.13, dur: 0.16, gain: 0.32, type: "sine" },
  { freq: 784, at: 0.26, dur: 0.24, gain: 0.3, type: "sine" },
];

let ctx: AudioContext | null = null;
let lastNoticeAt = 0;
let unlocked = false;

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

/** iOS ilk dokunuşta bağlamı askıda bırakır; sessiz tampon aynı dokunuşta çalınmalı. */
export function unlockSounds() {
  const ac = audio();
  if (!ac) return;
  if (ac.state === "suspended") void ac.resume();
  if (unlocked) return;
  try {
    const buffer = ac.createBuffer(1, 1, ac.sampleRate || 22050);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.connect(ac.destination);
    src.start(0);
    unlocked = true;
  } catch {
    /* ignore */
  }
}

function schedule(ac: AudioContext, tones: Tone[]) {
  const now = ac.currentTime;
  for (const tone of tones) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = tone.type ?? "sine";
    osc.frequency.value = tone.freq;
    gain.gain.setValueAtTime(0.0001, now + tone.at);
    gain.gain.exponentialRampToValueAtTime(tone.gain, now + tone.at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.at + tone.dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now + tone.at);
    osc.stop(now + tone.at + tone.dur + 0.02);
  }
}

function play(tones: Tone[]) {
  if (!soundsEnabled()) return;
  const ac = audio();
  if (!ac) return;
  unlockSounds();
  if (ac.state === "running") {
    schedule(ac, tones);
    return;
  }
  void ac.resume().then(() => {
    if (ac.state === "running" && soundsEnabled()) schedule(ac, tones);
  });
}

/** Düğme dokunuşu. */
export function playTap() {
  play(TAP_TONES);
}

/** Klavye tuşu. */
export function playKey() {
  play(KEY_TONES);
}

/** Sipariş bildirimi. Aynı olay hem kartta hem push'ta gelirse bir kez çalar. */
export function playNotice() {
  const now = Date.now();
  if (now - lastNoticeAt < 1200) return;
  lastNoticeAt = now;
  play(NOTICE_TONES);
}
