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
  return pieces.some((p) => ROOTS.some((r) => p.includes(r)));
}
