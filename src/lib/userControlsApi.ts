"use client";

import { errorMessageFromBody, readJson } from "@/lib/http/client";
import type { Account } from "@/lib/types";
import type { NotificationPrefs, ReportReason, ReportStatus } from "@/lib/userControls";

export type BlockedProvider = { providerId: string; name: string; blockedAt: string };

export type AdminProviderReport = {
  id: string;
  providerId: string;
  providerName: string;
  reporterName: string;
  reason: ReportReason;
  reasonLabel: string;
  note: string;
  status: ReportStatus;
  createdAt: string;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : JSON_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await readJson<{ data: T }>(res)).data;
}

export async function fetchBlocks() {
  return (await send<{ blocks: BlockedProvider[] }>("/api/account/blocks", "GET")).blocks;
}

export async function blockProvider(providerId: string) {
  return (await send<{ blocks: BlockedProvider[] }>("/api/account/blocks", "POST", { providerId })).blocks;
}

export async function unblockProvider(providerId: string) {
  return (await send<{ blocks: BlockedProvider[] }>("/api/account/blocks", "DELETE", { providerId })).blocks;
}

export async function reportProvider(input: { providerId: string; reason: ReportReason; note: string }) {
  await send("/api/account/reports", "POST", input);
}

export async function fetchNotificationPrefs() {
  return (await send<{ prefs: NotificationPrefs }>("/api/account/notification-prefs", "GET")).prefs;
}

export async function patchNotificationPrefs(patch: Partial<NotificationPrefs>) {
  return (await send<{ prefs: NotificationPrefs }>("/api/account/notification-prefs", "PATCH", patch)).prefs;
}

export async function requestPhoneChange(phone: string) {
  return send<{ phone: string; sms: string; demoCode: string }>("/api/account/phone/request", "POST", { phone });
}

export async function verifyPhoneChange(phone: string, code: string) {
  return (await send<{ account: Account }>("/api/account/phone/verify", "POST", { phone, code })).account;
}

/** JSON dosyasını indirir; hata zarfını Türkçe mesaja çevirir. */
export async function downloadMyData() {
  const res = await fetch("/api/account/export", { credentials: "same-origin" });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new Error(errorMessageFromBody(data));
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "komsudan-verilerim.json";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function fetchAdminReports() {
  return (await send<{ reports: AdminProviderReport[] }>("/api/admin/reports", "GET")).reports;
}

export async function patchAdminReport(id: string, status: ReportStatus) {
  return (await send<{ reports: AdminProviderReport[] }>("/api/admin/reports", "PATCH", { id, status })).reports;
}
