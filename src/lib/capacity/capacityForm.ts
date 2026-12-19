/** Kapasite formu: ham metinden doğrulama (istemci). Sunucu kuralıyla aynı: acil ≤ günlük − ½ makine. */
import { machinesToHalfUnits } from "@/lib/laundryModel";

/** "2,5" / "2.5" / "2" → makine; geçersizse null. Yarımlık adım şart. */
export function parseMachines(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || Math.round(n * 2) !== n * 2) return null;
  return n;
}

export type CapacityFormCheck = {
  dailyError: string | null;
  quotaError: string | null;
  halfUnitsPerDay: number | null;
  expressQuota: number;
  /** Normal siparişlere kalan makine/gün (hesaplanamıyorsa null). */
  normalLeftMachines: number | null;
};

export function checkCapacityForm(input: {
  machinesText: string;
  quotaText: string;
  express: boolean;
}): CapacityFormCheck {
  const machines = parseMachines(input.machinesText);
  let dailyError: string | null = null;
  if (machines == null) dailyError = "Makine sayısını ½’lik adımlarla yaz (ör. 3 ya da 2,5).";
  else if (machines < 1) dailyError = "Günlük kapasite en az 1 makine.";
  else if (machines > 12) dailyError = "Günlük kapasite en fazla 12 makine.";

  let quotaMachines = 0;
  let quotaError: string | null = null;
  if (input.express) {
    const q = parseMachines(input.quotaText);
    if (q == null) quotaError = "Acil için ayıracağın makineyi ½’lik adımlarla yaz.";
    else if (q < 0.5) quotaError = "Acil teslim açıkken en az ½ makine ayır.";
    else {
      quotaMachines = q;
      if (machines != null && !dailyError) {
        if (q > machines) quotaError = "Acil kontenjan günlük makineyi aşamaz.";
        else if (q > machines - 0.5)
          quotaError = "Acil kontenjan günlük makinenin tamamı olamaz; normal siparişlere en az ½ makine bırak.";
      }
    }
  }
  const halfUnitsPerDay = machines != null && !dailyError ? machinesToHalfUnits(machines) : null;
  return {
    dailyError,
    quotaError,
    halfUnitsPerDay,
    expressQuota: input.express ? machinesToHalfUnits(quotaMachines) : 0,
    normalLeftMachines: machines != null && !dailyError ? Math.max(0, machines - quotaMachines) : null,
  };
}
