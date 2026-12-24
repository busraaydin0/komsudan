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
  "salak",
  "aptal",
  "dangalak",
  "ahmak",
  "beyinsiz",
  "embesil",
  "gavat",
  "kaltak",
  "pust",
];

/** Yalnız parçanın tamamıyla eşleşen kısa küfür ve kısaltmalar ("amk", "a.m.k", "aq", "oç"). */
const EXACT = new Set(["amk", "amq", "awk", "aq", "amina", "oc", "sg", "mk"]);

/**
 * "mal" tek başına hakaret değil ("malzeme", "mal teslim"); yalnız hitap kalıbında:
 * "mal mısın", "mal herif", "malın teki", "seni mal" ... Katlanmış (ı→i, ş→s) metinde aranır.
 */
const INSULT_PHRASES =
  /(?:^|[^a-z])(?:mal\s+(?:misin|misiniz|misin\s*sen|herif|adam|kari|olma|oglu)|malin\s+teki|(?:seni|sen)\s+mal(?:\s|$|[!?.,])|geri\s+zekal)/;

function foldInsult(raw: string): string {
  return raw
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
}

export function hasProfanity(body: string): boolean {
  if (INSULT_PHRASES.test(foldInsult(body))) return true;
  // "piç" katlanınca İngilizce "pic" (fotoğraf) ile karışır; yalnız ç ile yazılmışsa.
  if (/(^|[^\p{L}])piç($|[^\p{L}])/iu.test(body)) return true;
  const pieces = matchPieces(body);
  if (pieces.some((p) => EXACT.has(p))) return true;
  if (pieces.some((p) => ROOTS.some((r) => p.includes(r)))) return true;
  // Harfi düşmüş / araya harf sıkışmış yazım ("orspu", "siktiir"): yalnız uzun köklerde, yanlış pozitif olmasın.
  return pieces.some((p) => ROOTS.some((r) => r.length >= 6 && nearMissPrefix(p, r)));
}

function consonants(word: string): string {
  return word.replace(/[aeiou]/g, "");
}

function isSubsequence(small: string, big: string): boolean {
  let i = 0;
  for (const ch of big) {
    if (ch === small[i]) i += 1;
    if (i === small.length) return true;
  }
  return small.length === 0;
}

/** Ekli türevler için ("orspular"): parçanın kök uzunluğu civarındaki başlangıcına bakılır. */
function nearMissPrefix(token: string, root: string): boolean {
  for (let len = root.length - 2; len <= root.length + 2; len += 1) {
    if (len <= token.length && nearMiss(token.slice(0, len), root)) return true;
  }
  return false;
}

function nearMiss(token: string, root: string): boolean {
  if (token.length < 4 || token[0] !== root[0]) return false;
  const dropped = root.length - token.length;
  // Yalnız ünlü düşmüşse ("sktr", "orspu"); ünsüz düşerse "sıkıntı" → "siktir" gibi yanlış eşleşir.
  if (dropped > 0 && dropped <= 2) return isSubsequence(token, root) && consonants(token) === consonants(root);
  const inserted = token.length - root.length;
  if (inserted > 0 && inserted <= 2) return isSubsequence(root, token);
  return false;
}
