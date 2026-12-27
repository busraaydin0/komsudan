import { z } from "zod";

/**
 * Sunucu bu adrese POST atar (web-push). Herhangi bir URL kabul edilirse saldırgan iç ağa / bulut
 * metadata servisine istek attırabilir (SSRF). Yalnız tarayıcıların gerçek push servisleri, yalnız HTTPS.
 */
const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "web.push.apple.com"];
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

export function isAllowedPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

export const pushSubscribeSchema = z.object({
  endpoint: z
    .string()
    .url("Bildirim adresi geçersiz.")
    .max(2000)
    .refine(isAllowedPushEndpoint, "Bildirim adresi desteklenen bir push servisine ait değil."),
  keys: z.object({
    p256dh: z.string().min(8, "Bildirim anahtarı eksik.").max(200),
    auth: z.string().min(8, "Bildirim anahtarı eksik.").max(200),
  }),
});
