import { normalizeForMatch } from "./normalize";

/** Kelime başına eşleştirme anahtarı: TR katlama + leet + noktalama atma ("a.m.k!" → "amk"). */
export function matchKey(word: string): string {
  return normalizeForMatch(word).replace(/[^a-z0-9]/g, "");
}

/**
 * Mesajı eşleştirme parçalarına böler:
 * - her kelime tek başına,
 * - harf harf yazılmış diziler birleşik ("a m k" → "amk", "s i k t i r" → "siktir"),
 * - iki kısa parça yan yanaysa birleşik ("sik tir" → "siktir").
 * Uzun kelimeler birleştirilmez; "yaşı Kerim" gibi normal metin kelime sınırında yanlış eşleşmez.
 */
export function matchPieces(body: string): string[] {
  const keys = body
    .split(/\s+/)
    .map(matchKey)
    .filter(Boolean);
  const out = new Set(keys);
  let run = "";
  for (const k of keys) {
    if (k.length === 1) {
      run += k;
      continue;
    }
    if (run.length >= 2) out.add(run);
    run = "";
  }
  if (run.length >= 2) out.add(run);
  for (let i = 0; i + 1 < keys.length; i++) {
    if (keys[i].length <= 3 && keys[i + 1].length <= 4) out.add(keys[i] + keys[i + 1]);
  }
  return [...out];
}
