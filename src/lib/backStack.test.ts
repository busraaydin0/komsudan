import { describe, expect, it } from "vitest";
import { createBackStack } from "@/lib/backStack";

/** Tarayıcı geçmişinin küçük bir taklidi: go() popstate'i ertelenmiş olarak tetikler. */
function fakeBrowser() {
  const entries: unknown[] = [{ __NA: true }];
  let index = 0;
  let onPop: ((state: unknown) => void) | null = null;
  const queue: (() => void)[] = [];
  let clock = 1000;
  const history = {
    get state() {
      return entries[index];
    },
    pushState(data: unknown) {
      entries.splice(index + 1);
      entries.push(data);
      index += 1;
    },
    replaceState(data: unknown) {
      entries[index] = data;
    },
    go(delta: number) {
      queue.push(() => {
        index = Math.max(0, Math.min(entries.length - 1, index + delta));
        onPop?.(entries[index]);
      });
    },
  };
  const stack = createBackStack({
    history,
    listen: (fn) => {
      onPop = fn;
    },
    defer: (fn) => queue.push(fn),
    now: () => (clock += 1),
    pathname: () => "/",
  });
  return {
    stack,
    get depth() {
      return index;
    },
    back() {
      history.go(-1);
      this.flush();
    },
    flush() {
      while (queue.length) queue.shift()!();
    },
  };
}

describe("backStack", () => {
  it("geri tuşu en üstteki katmanı kapatır, alttakini korur", () => {
    const b = fakeBrowser();
    const closed: string[] = [];
    b.stack.open(() => closed.push("tab"));
    b.stack.open(() => closed.push("sheet"));
    expect(b.depth).toBe(2);
    b.back();
    expect(closed).toEqual(["sheet"]);
    b.back();
    expect(closed).toEqual(["sheet", "tab"]);
    expect(b.depth).toBe(0);
  });

  it("butonla kapanan katmanın geçmiş kaydı geri alınır (sonraki geri tuşu boşa gitmez)", () => {
    const b = fakeBrowser();
    const closed: string[] = [];
    b.stack.open(() => closed.push("tab"));
    const release = b.stack.open(() => closed.push("sheet"));
    release();
    b.flush();
    expect(b.depth).toBe(1);
    expect(closed).toEqual([]);
    b.back();
    expect(closed).toEqual(["tab"]);
  });

  it("kapanıp hemen yenisi açılınca kayıt yeniden kullanılır", () => {
    const b = fakeBrowser();
    const closed: string[] = [];
    const releaseA = b.stack.open(() => closed.push("a"));
    releaseA();
    b.stack.open(() => closed.push("b"));
    b.flush();
    expect(b.depth).toBe(1);
    b.back();
    expect(closed).toEqual(["b"]);
  });

  it("aynı anda kapanan birden çok katmanın kayıtları birlikte temizlenir", () => {
    const b = fakeBrowser();
    const r1 = b.stack.open(() => undefined);
    const r2 = b.stack.open(() => undefined);
    const r3 = b.stack.open(() => undefined);
    r3();
    r2();
    r1();
    b.flush();
    expect(b.depth).toBe(0);
  });

  it("geri tuşuyla kapanan katmanın release'i ikinci kez geri gitmez", () => {
    const b = fakeBrowser();
    b.stack.open(() => undefined);
    const release = b.stack.open(() => undefined);
    b.back();
    release();
    b.flush();
    expect(b.depth).toBe(1);
  });

  it("replaceUrl kayıt id'sini korur", () => {
    const b = fakeBrowser();
    const closed: string[] = [];
    b.stack.open(() => closed.push("tab"));
    b.stack.replaceUrl("/?tab=hesap");
    b.back();
    expect(closed).toEqual(["tab"]);
  });

  it("geri tuşu yetim kayda düşerse onu da atlar", () => {
    const b = fakeBrowser();
    const closed: string[] = [];
    const releaseLower = b.stack.open(() => closed.push("onboarding"));
    b.stack.open(() => closed.push("tab"));
    releaseLower(); // alttaki katman, üstteki açıkken kapandı → gömülü yetim kayıt
    b.flush();
    expect(b.depth).toBe(2);
    b.back();
    expect(closed).toEqual(["tab"]);
    expect(b.depth).toBe(0);
  });

  it("kırpma sonrası adres çubuğu son sekme adresinde kalır", () => {
    const urls: (string | undefined)[] = [];
    const entries: unknown[] = [{}];
    let index = 0;
    let onPop: ((s: unknown) => void) | null = null;
    const queue: (() => void)[] = [];
    let clock = 0;
    const stack = createBackStack({
      history: {
        get state() {
          return entries[index];
        },
        pushState(d) {
          entries.splice(index + 1);
          entries.push(d);
          index += 1;
        },
        replaceState(d, _u, url) {
          entries[index] = d;
          urls.push(url);
        },
        go(delta) {
          queue.push(() => {
            index += delta;
            onPop?.(entries[index]);
          });
        },
      },
      listen: (fn) => {
        onPop = fn;
      },
      defer: (fn) => queue.push(fn),
      now: () => (clock += 1),
      pathname: () => "/",
    });
    stack.open(() => undefined); // sekme
    const releaseThread = stack.open(() => undefined); // sohbet
    stack.replaceUrl("/?tab=hesap"); // sohbet açıkken başka sekmeye geçildi
    releaseThread();
    while (queue.length) queue.shift()!();
    expect(index).toBe(1);
    expect(urls[urls.length - 1]).toBe("/?tab=hesap");
  });
});
