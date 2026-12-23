const SOUND_KEY = "komsu_sound";

export type Tone = { freq: number; at: number; dur: number; gain: number; type?: OscillatorType };

/** Uygulama içi dokunuş: kısa mekanik tık, nota değil. */
export const TAP_CLICK = { dur: 0.028, gain: 0.42, highpass: 1800 };
/** Klavye: daha kısa ve yumuşak tık. */
export const KEY_CLICK = { dur: 0.016, gain: 0.22, highpass: 2400 };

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

function scheduleClick(ac: AudioContext, click: { dur: number; gain: number; highpass: number }) {
  const length = Math.max(1, Math.floor(ac.sampleRate * click.dur));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const fade = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * fade * fade;
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = click.highpass;
  const gain = ac.createGain();
  gain.gain.value = click.gain;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ac.destination);
  src.start();
}

/** Düğme dokunuşu. */
export function playTap() {
  withAudio((ac) => scheduleClick(ac, TAP_CLICK));
}

/** Klavye tuşu. */
export function playKey() {
  withAudio((ac) => scheduleClick(ac, KEY_CLICK));
}

/** Sipariş bildirimi. Aynı olay hem kartta hem push'ta gelirse bir kez çalar. */
export function playNotice() {
  const now = Date.now();
  if (now - lastNoticeAt < 1200) return;
  lastNoticeAt = now;
  withAudio((ac) => scheduleTones(ac, NOTICE_TONES));
}
