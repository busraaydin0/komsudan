const SOUND_KEY = "komsu_sound";
const SOUND_CACHE = "komsu-sound";

export type Tone = { freq: number; at: number; dur: number; gain: number; type?: OscillatorType };

export type Pop = { from: number; to: number; dur: number; gain: number };

/** Uygulama içi dokunuş: yumuşak, kısa baloncuk. */
export const TAP_POP: Pop = { from: 920, to: 460, dur: 0.07, gain: 0.24 };
/** Klavye: daha kısa ve ince baloncuk. */
export const KEY_POP: Pop = { from: 1180, to: 760, dur: 0.04, gain: 0.14 };

/** Sipariş bildirimi: iki vuruşlu zil. Tıklamadan ayrı duyulur. */
export const NOTICE_TONES: Tone[] = [
  { freq: 880, at: 0, dur: 0.28, gain: 0.36, type: "sine" },
  { freq: 659, at: 0.22, dur: 0.4, gain: 0.34, type: "sine" },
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
  if (store && store === storage()) publishSoundPref(on);
}

/** Kapalı tercih service worker'a da yazılır; telefon bildirimi sessiz düşer. */
export function publishSoundPref(on = soundsEnabled()) {
  if (typeof window === "undefined") return;
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "sound-pref", on });
  } catch {
    /* ignore */
  }
  if (!("caches" in window)) return;
  void caches
    .open(SOUND_CACHE)
    .then((cache) => cache.put("/sound-pref", new Response(on ? "1" : "0")))
    .catch(() => {});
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

function withAudio(run: (ac: AudioContext) => void) {
  if (!soundsEnabled()) return;
  const ac = audio();
  if (!ac) return;
  unlockSounds();
  if (ac.state === "running") {
    run(ac);
    return;
  }
  void ac.resume().then(() => {
    if (ac.state === "running" && soundsEnabled()) run(ac);
  });
}

function scheduleTones(ac: AudioContext, tones: Tone[]) {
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

function schedulePop(ac: AudioContext, pop: Pop) {
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(pop.from, now);
  osc.frequency.exponentialRampToValueAtTime(pop.to, now + pop.dur);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(pop.gain, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + pop.dur);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + pop.dur + 0.02);
}

/** Düğme dokunuşu. */
export function playTap() {
  withAudio((ac) => schedulePop(ac, TAP_POP));
}

/** Klavye tuşu. */
export function playKey() {
  withAudio((ac) => schedulePop(ac, KEY_POP));
}

/** Sipariş bildirimi. Aynı olay hem kartta hem push'ta gelirse bir kez çalar. */
export function playNotice() {
  const now = Date.now();
  if (now - lastNoticeAt < 1200) return;
  lastNoticeAt = now;
  withAudio((ac) => scheduleTones(ac, NOTICE_TONES));
}
