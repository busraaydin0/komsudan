/** Cep / e-posta / IBAN. "3 adet" ve "14:00" gibi normal sayılar geçsin. */

const EMAIL = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
const MAIL_HOSTS = "gmail|hotmail|outlook|yahoo|icloud|yandex";
/** "ali at gmail com", "ali (at) hotmail", "gmail nokta com" gibi gizlenmiş adresler. */
const EMAIL_SPELLED = new RegExp(
  `(?:\\b(?:at|et)\\b[\\s\\])]*(?:${MAIL_HOSTS})\\b)|(?:\\b(?:${MAIL_HOSTS})\\s*(?:\\.|\\bnokta\\b|\\bdot\\b)?\\s*com\\b)`,
  "i",
);
const IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
/** Ayırıcılar silindikten sonra rakam koşusunun tamamı bir TR cep numarası mı? */
const MOBILE_RUN = /^(?:0090|90)?0?5\d{9}$/;
const SEPARATORS = /[\s().\-/]+/g;

export function hasMobileNumber(body: string): boolean {
  const compact = body.replace(SEPARATORS, "");
  const runs = compact.match(/\d+/g) ?? [];
  return runs.some((run) => MOBILE_RUN.test(run));
}

export function hasPersonalInfo(body: string): boolean {
  if (EMAIL.test(body) || EMAIL_SPELLED.test(body) || IBAN.test(body)) return true;
  return hasMobileNumber(body);
}
