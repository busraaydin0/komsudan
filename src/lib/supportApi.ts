import { readJson, unwrapEnvelope } from "@/lib/http/client";
import type { StaffSupportRequestItem, SupportRequestItem } from "@/lib/services/supportService";
import type { SupportTopic } from "@/lib/validation/support.schema";

export const SUPPORT_TOPIC_LABELS: Record<SupportTopic, string> = {
  siparis: "Sipariş / teslim",
  odeme: "Cüzdan / ödeme",
  hizmet_veren: "Hizmet veren olmak",
  hesap: "Hesap / giriş",
  kvkk: "Kişisel veriler (KVKK)",
  diger: "Diğer",
};

export async function postSupportRequest(body: { topic: SupportTopic; message: string; orderCode?: string }) {
  return unwrapEnvelope(
    await readJson<{ data?: { id: string }; id?: string }>(
      await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
}

export async function fetchAdminSupport() {
  const data = unwrapEnvelope(
    await readJson<{ data?: { requests: StaffSupportRequestItem[] }; requests?: StaffSupportRequestItem[] }>(
      await fetch("/api/admin/support"),
    ),
  );
  return data.requests;
}

export async function fetchMySupport() {
  const data = unwrapEnvelope(
    await readJson<{ data?: { requests: SupportRequestItem[] }; requests?: SupportRequestItem[] }>(
      await fetch("/api/support", { cache: "no-store" }),
    ),
  );
  return data.requests;
}

export async function patchSupportRequest(id: string, body: { reply?: string; close?: boolean }) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { request: StaffSupportRequestItem }; request?: StaffSupportRequestItem }>(
      await fetch(`/api/admin/support/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.request;
}
