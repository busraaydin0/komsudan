import { normalizeForMatch } from "./normalize";

const ROOTS = [
  "amk",
  "aminakoyim",
  "aminakoy",
  "sikerim",
  "siktir",
  "orospu",
  "orospucocugu",
  "yarrak",
  "amcik",
  "gerizekali",
  "pic",
  "gavat",
  "kahpe",
  "kaltak",
  "serefsiz",
  "pust",
  "yavsak",
  "ibne",
  "gotveren",
];

const MATCH = ROOTS.map((w) => normalizeForMatch(w)).filter((w) => w.length >= 3);

function isSubsequence(small: string, big: string): boolean {
  let i = 0;
  for (const ch of big) {
    if (ch === small[i]) i += 1;
    if (i === small.length) return true;
  }
  return small.length === 0;
}

function skeleton(word: string): string {
  return word.replace(/[aeiou]/g, "");
}

function tokens(raw: string): string[] {
  return raw
    .toLocaleLowerCase("tr-TR")
    .split(/[^0-9a-zçğıöşüâîû@]+/i)
    .map((part) => normalizeForMatch(part))
    .filter(Boolean);
}

/** Kök, harf düşmüş yazım, ek ve araya harf sıkışmış türev. */
function hits(token: string, root: string): boolean {
  if (!token || !root) return false;
  if (token.includes(root)) return true;
  if (token[0] !== root[0] || token.length < 3) return false;

  const dropped = root.length - token.length;
  if (dropped > 0 && dropped <= 2 && isSubsequence(token, root)) return true;

  const inserted = token.length - root.length;
  if (inserted > 0 && inserted <= 2 && isSubsequence(root, token)) return true;

  const tokenBones = skeleton(token);
  const rootBones = skeleton(root);
  if (rootBones.length >= 3 && tokenBones.startsWith(rootBones) && token.length <= root.length + 8) {
    return true;
  }
  return false;
}

export function hasProfanity(body: string): boolean {
  const flat = normalizeForMatch(body);
  if (!flat) return false;
  if (MATCH.some((root) => flat.includes(root))) return true;

  const parts = tokens(body);
  if (MATCH.some((root) => parts.some((token) => hits(token, root)))) return true;

  // "o r s p u" gibi boşlukla bölünmüş kısa yazım.
  if (flat.length <= 16) return MATCH.some((root) => hits(flat, root));
  return false;
}
