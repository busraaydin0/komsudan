/**
 * Telefonun geri tuşu / iOS kaydırarak geri: açık sheet, modal, alt ekran veya adım
 * uygulamadan çıkmak yerine bir öncekine döner.
 *
 * Her açık katman tarayıcı geçmişine `kBack` id'li bir kayıt ekler (URL değişmez).
 * - Geri tuşu: popstate gelir; o kayıttan sonra açılan tüm katmanlar (id > mevcut) kapanır.
 * - Katman ekrandaki butonla kapanırsa: kendi kaydı en üstteyse geçmişten geri alınır
 *   (sonraki geri tuşu boşa gitmesin). Hemen ardından yeni katman açılırsa kayıt yeniden kullanılır.
 */

type HistoryLike = {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string, url?: string): void;
  go(delta: number): void;
};

export type BackEnv = {
  history: HistoryLike;
  /** popstate dinleyicisini bir kez bağlar. */
  listen(onPop: (state: unknown) => void): void;
  defer(fn: () => void): void;
  now(): number;
  /** Şu anki sayfa yolu (ör. "/"). */
  pathname(): string;
};

type Entry = { id: number; close: () => void };

function backId(state: unknown): number {
  const v = (state as { kBack?: unknown } | null)?.kBack;
  return typeof v === "number" ? v : 0;
}

function withBackId(state: unknown, id: number): Record<string, unknown> {
  const base = state && typeof state === "object" ? (state as Record<string, unknown>) : {};
  return { ...base, kBack: id };
}

export function createBackStack(env: BackEnv) {
  let seq = 0;
  let listening = false;
  let trimQueued = false;
  let ignorePops = 0;
  /** Açık katmanlar (id artan sırada). */
  let live: Entry[] = [];
  /** Bu oturumda geçmişe eklediğimiz kayıtlar (eski → yeni); kapanmış olanlar "yetim". */
  let pushed: number[] = [];
  /** Son replaceUrl: geçmiş kırpılınca (go(-n)) adres çubuğu eski sekmeye dönmesin. */
  let lastUrl: { url: string; path: string } | null = null;

  const isLive = (id: number) => live.some((e) => e.id === id);

  function nextId() {
    // Sayfa yenilense de geçmişteki eski kayıtlardan büyük kalsın.
    seq = Math.max(seq + 1, env.now());
    return seq;
  }

  function onPop(state: unknown) {
    if (ignorePops > 0) {
      ignorePops -= 1;
      if (lastUrl && lastUrl.path === env.pathname()) {
        const id = backId(state);
        env.history.replaceState(id ? { kBack: id } : null, "", lastUrl.url);
      }
      return;
    }
    const cur = backId(state);
    while (pushed.length && pushed[pushed.length - 1]! > cur) pushed.pop();
    const closing = live.filter((e) => e.id > cur).reverse();
    live = live.filter((e) => e.id <= cur);
    for (const e of closing) e.close();
    // Kapanmış bir katmanın kaydına düştüysek onu da atla (geri tuşu boşa basılmış gibi olmasın).
    if (cur && !isLive(cur) && pushed[pushed.length - 1] === cur) queueTrim();
  }

  function queueTrim() {
    if (trimQueued) return;
    trimQueued = true;
    env.defer(trim);
  }

  function trim() {
    trimQueued = false;
    const top = backId(env.history.state);
    if (!top || pushed[pushed.length - 1] !== top) return;
    let n = 0;
    for (let i = pushed.length - 1; i >= 0 && !isLive(pushed[i]!); i -= 1) n += 1;
    if (!n) return;
    pushed = pushed.slice(0, pushed.length - n);
    ignorePops += 1;
    env.history.go(-n);
  }

  function open(close: () => void): () => void {
    if (!listening) {
      listening = true;
      env.listen(onPop);
    }
    const id = nextId();
    const state = env.history.state;
    const top = backId(state);
    if (top && !isLive(top)) {
      // Az önce kapanan katmanın kaydı hâlâ en üstte: yenisi onu devralır.
      env.history.replaceState(withBackId(state, id), "");
      if (pushed[pushed.length - 1] === top) pushed[pushed.length - 1] = id;
      else pushed.push(id);
    } else {
      env.history.pushState(withBackId(state, id), "");
      pushed.push(id);
    }
    live.push({ id, close });

    return () => {
      if (!isLive(id)) return;
      live = live.filter((e) => e.id !== id);
      queueTrim();
    };
  }

  /** URL'yi değiştirirken mevcut kaydın `kBack` bilgisini korur. */
  function replaceUrl(url: string) {
    const id = backId(env.history.state);
    lastUrl = { url, path: url.split(/[?#]/)[0] || "/" };
    env.history.replaceState(id ? { kBack: id } : null, "", url);
  }

  return { open, replaceUrl };
}

let browserStack: ReturnType<typeof createBackStack> | null = null;

export function backStack() {
  if (!browserStack) {
    browserStack = createBackStack({
      history: window.history,
      listen: (onPop) => window.addEventListener("popstate", (e) => onPop(e.state)),
      defer: (fn) => window.setTimeout(fn, 0),
      now: () => Date.now(),
      pathname: () => window.location.pathname,
    });
  }
  return browserStack;
}
