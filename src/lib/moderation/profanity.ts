import { matchPieces } from "./tokens";

/** Parçanın içinde geçerse küfür sayılan kökler (eşleştirme anahtarı biçiminde). */
const ROOTS = [
  "aminakoy",
  "aminakoyim",
  "amcik",
  "sikerim",
  "sikeyim",
  "sikiyim",
  "siktir",
  "sikik",
  "orospu",
  "yarrak",
  "pezevenk",
  "kahpe",
  "yavsak",
  "serefsiz",
  "gotveren",
  "ibne",
  "gerizekali",
];

/** Yalnız parçanın tamamıyla eşleşen kısa küfür ve kısaltmalar ("amk", "a.m.k", "aq", "oç"). */
const EXACT = new Set(["amk", "amq", "awk", "aq", "amina", "oc", "sg", "mk"]);

export function hasProfanity(body: string): boolean {
  // "piç" katlanınca İngilizce "pic" (fotoğraf) ile karışır; yalnız ç ile yazılmışsa.
  if (/(^|[^\p{L}])piç($|[^\p{L}])/iu.test(body)) return true;
  const pieces = matchPieces(body);
  if (pieces.some((p) => EXACT.has(p))) return true;
  return pieces.some((p) => ROOTS.some((r) => p.includes(r)));
}
