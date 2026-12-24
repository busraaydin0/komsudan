/** TR IBAN: "TR" + 2 kontrol + 24 basamak (toplam 26), ISO 13616 mod-97 doğrulaması. */

export function compactIban(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export function ibanError(raw: string): string | null {
  const iban = compactIban(raw);
  if (!iban) return "IBAN gerekli.";
  if (!iban.startsWith("TR")) return "IBAN TR ile başlamalı.";
  if (!/^TR\d{24}$/.test(iban)) return "TR IBAN 26 karakter olmalı: TR ve 24 rakam.";
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of numeric) rem = (rem * 10 + Number(ch)) % 97;
  if (rem !== 1) return "IBAN geçersiz; rakamları kontrol et.";
  return null;
}

/** "TR33 **** **** **** **** **26" */
export function maskIban(raw: string): string {
  const iban = compactIban(raw);
  return `${iban.slice(0, 4)} •••• ${iban.slice(-4)}`;
}
