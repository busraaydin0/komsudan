import { readJson, unwrapEnvelope } from "@/lib/http/client";
import type { SupportRequestItem } from "@/lib/services/supportService";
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
    await readJson<{ data?: { requests: SupportRequestItem[] }; requests?: SupportRequestItem[] }>(
      await fetch("/api/admin/support"),
    ),
  );
  return data.requests;
}
