export type SheetSnap = "low" | "mid" | "tall";

const TAP_PX = 12;

/** Sap sürüklemesi: yukarı büyütür, aşağı küçültür. Kısa dokunuş aç/kapa. */
export function sheetSnapAfterDrag(current: SheetSnap, dy: number, threshold = TAP_PX): SheetSnap {
  if (Math.abs(dy) < threshold) return current === "tall" ? "mid" : "tall";
  if (dy > 0) return current === "low" ? "mid" : "tall";
  return current === "tall" ? "mid" : "low";
}

export function sheetHeightPx(
  snap: SheetSnap,
  viewportH: number,
  tallPx: number,
): number {
  if (snap === "tall") return tallPx;
  if (snap === "mid") return Math.round(viewportH * 0.38);
  return 72;
}
