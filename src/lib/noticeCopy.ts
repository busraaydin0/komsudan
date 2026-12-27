/** Sipariş ve hatırlatma metinleri. Çamaşır kayıt defterinden. */

import { halfUnitsToMachines } from "@/lib/laundryModel";

export type NoticeKind = "created" | "accepted" | "ready" | "completed" | "rejected" | "cancelled" | "pickup";

export type NoticeCtx = {
  packageId?: string | null;
  /** Yarım-makine birimi (orders.machine_units). */
  machineUnits: number;
  productName?: string | null;
  orderId: string;
  /** Kullanıcıya gösterilen sipariş kodu (KL-…); yoksa iç id gösterilmez. */
  publicCode?: string | null;
  /** Alım penceresi metni, ör. "Cmt 21 Ara 10:00–12:00". */
  pickupWindow?: string | null;
  pickupCode?: string | null;
  /** Alımda çamaşırı kim götürür; metin buna göre "kapına gelir" / "sen götür" der. */
  handoff?: string | null;
};

type Line = { title: string; body: string };
type Fill = {
  qty: string;
  ref: string;
  code: string;
  rawCode: string;
  pickup: string;
  readyText: string;
  customerDrops: boolean;
};
type Template = { title: string; body: (c: Fill) => string };

const LAUNDRY_PACKS = new Set(["camasir", "yikama", "katlama", "tam"]);

export function noticeCategory(packageId?: string | null): string {
  const id = (packageId ?? "").trim();
  if (!id || LAUNDRY_PACKS.has(id)) return "camasir";
  return "camasir";
}

/** Yarım-makine birimini kullanıcı diline çevirir: "≈½ makine", "≈1 makine", "≈1,5 makine". */
export function machinesLabel(halfUnits: number): string {
  const machines = halfUnitsToMachines(Math.max(0, halfUnits));
  if (machines === 0.5) return "≈½ makine";
  return `≈${machines.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} makine`;
}

/** Hazır bildirimi: katlanmış/ütülü yalnız ilgili pakette söylenir. */
export function readyDescription(packageId?: string | null): string {
  if (packageId === "tam") return "ütülü ve katlanmış, teslime hazır";
  if (packageId === "katlama") return "katlanmış, teslime hazır";
  return "teslime hazır";
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

function fill(t: Template, ctx: NoticeCtx): Line {
  const code = ctx.pickupCode ? ` Teslim kodun: ${ctx.pickupCode}.` : "";
  const qty = machinesLabel(ctx.machineUnits);
  return {
    title: t.title,
    body: t.body({
      qty,
      ref: ctx.publicCode?.trim() || "Siparişin",
      code,
      rawCode: ctx.pickupCode?.trim() || "",
      pickup: ctx.pickupWindow?.trim() || "",
      readyText: readyDescription(ctx.packageId),
      customerDrops: ctx.handoff === "customer_drops",
    }),
  };
}

const CAMASIR: Record<NoticeKind, Template[]> = {
  created: [
    {
      title: "Yeni çamaşır siparişi",
      body: (c) =>
        `${c.ref} · ${c.qty}.${c.customerDrops ? " Müşteri çamaşırı senin kapına getirecek." : ""} Kabul veya red için Hizmet sekmesine bak.`,
    },
  ],
  accepted: [
    {
      title: "Siparişin kabul edildi",
      body: (c) =>
        `${c.ref} kabul edildi.${c.pickup ? ` Alım: ${c.pickup}.` : ""} ${
          c.customerDrops
            ? "Çamaşırı bu pencerede hizmet verenin kapısına sen götür; yol tarifi sipariş ekranında."
            : "Çamaşır henüz alınmadı."
        }`,
    },
  ],
  ready: [
    { title: "Çamaşırın hazır", body: (c) => `${c.ref} ${c.readyText}.${c.code}` },
  ],
  completed: [
    { title: "Teslim edildi", body: (c) => `${c.ref} teslim edildi. Ödeme tamamlandı.` },
  ],
  rejected: [
    { title: "Sipariş reddedildi", body: (c) => `${c.ref} kabul edilmedi. Ayrılan tutar bakiyene döndü.` },
  ],
  cancelled: [
    { title: "Sipariş iptal edildi", body: (c) => `${c.ref} iptal edildi. Ayrılan tutar bakiyene döndü, ödeme alınmadı.` },
  ],
  pickup: [{ title: "Yeni teslim kodu", body: (c) => `Beş hatalı deneme oldu. Yeni kod: ${c.rawCode || "—"}.` }],
};

const ORDER: Record<string, Record<NoticeKind, Template[]>> = { camasir: CAMASIR };

export function pickOrderNotice(kind: NoticeKind, ctx: NoticeCtx): Line {
  const cat = noticeCategory(ctx.packageId);
  const bank = ORDER[cat] ?? CAMASIR;
  return fill(pick(bank[kind]), ctx);
}

export const NUDGES: Record<string, Line[]> = {
  camasir: [
    { title: "Çamaşırlar birikti mi?", body: "Komşudan hallet. Kapında elden teslim et, temiz al." },
    { title: "Sepet dolu duruyor.", body: "Yıkamayı yarına bırakma. Komşudan bugün yetişir." },
    { title: "Komşu makinesi boş.", body: "Çukurambar’da yer var. Birikenleri Komşudan hallet." },
    { title: "Ütü yığını mı bu?", body: "Tam paketi seç, ütüsü de bizde. Komşudan gönder." },
    { title: "Eve kimse girmez.", body: "Çamaşır kapında elden alınır. Biriktiyse Komşudan." },
    { title: "Hatırlatma: çamaşır günü", body: "Sepete bir göz at. Dolduysa Komşudan hallet." },
  ],
};

export function pickNudgeCopy(excludeTitle?: string | null) {
  const pool = NUDGES.camasir!;
  const list = excludeTitle ? pool.filter((item) => item.title !== excludeTitle) : pool;
  return pick(list.length ? list : pool);
}
