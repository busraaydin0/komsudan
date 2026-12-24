"use client";

/**
 * Bilgi sayfalarından (Yardım, KVKK…) "Uygulamaya dön": kullanıcının kaldığı sekmeye
 * (ör. Hesap) dönülür; haritaya atılmaz. Yalnız bu sekmenin bellek ömrü boyunca tutulur.
 */
let lastAppUrl = "/";

export function rememberAppUrl(url: string) {
  if (url.startsWith("/") && !url.startsWith("//")) lastAppUrl = url;
}

export function appReturnUrl() {
  return lastAppUrl;
}
