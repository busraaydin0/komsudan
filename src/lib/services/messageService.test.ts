import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { insertOrderItem } from "@/lib/db/orderItems";
import { insertOrderRow } from "@/lib/db/orders";
import { db } from "@/lib/db/client";
import { latestNotificationOfType } from "@/lib/db/notifications";
import { requestOtp, verifyOtp, loadUser } from "./authService";
import {
  deleteOrderMessage,
  inboxTitle,
  listMessageInbox,
  listOrderMessages,
  MSG_PER_MINUTE,
  readOrderMessages,
  reportOrderMessage,
  sendOrderMessage,
} from "./messageService";

async function customer(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function seedOrder(id: string, userId: string, providerId = "elif") {
  const now = new Date().toISOString();
  insertOrderRow({
    id,
    provider_id: providerId,
    package_id: "yikama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 18:00–19:00",
    note: "",
    total: 180,
    commission: 18,
    status: "accepted",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
  });
  insertOrderItem({
    order_id: id,
    kind: "size",
    variant: "orta",
    qty: 1,
    unit_price: 180,
  });
}

describe("sipariş mesajı", () => {
  it("taraf gönderir, yabancı 404, idempotent client id, bildirim gider", async () => {
    const user = await customer("5550000401");
    const stranger = await customer("5550000402");
    seedOrder("ord-msg-1", user.id);
    const provider = loadUser("elif")!;

    const sent = sendOrderMessage(user, "ord-msg-1", {
      body: "Yarın 14:00 uygun mudur?",
      clientMessageId: "client-msg-1-aaaa",
    });
    expect(sent.message.body).toBe("Yarın 14:00 uygun mudur?");
    expect(sent.warning).toBe(false);

    const again = sendOrderMessage(user, "ord-msg-1", {
      body: "Yarın 14:00 uygun mudur?",
      clientMessageId: "client-msg-1-aaaa",
    });
    expect(again.message.id).toBe(sent.message.id);

    expect(() => listOrderMessages(stranger, "ord-msg-1")).toThrow(ApiError);
    expect(() => sendOrderMessage(stranger, "ord-msg-1", { body: "Merhaba komşu." })).toThrow(ApiError);

    const notice = latestNotificationOfType(provider.id, "order_message");
    expect(notice?.order_id).toBe("ord-msg-1");
    expect(notice?.body).not.toContain("14:00");

    const listed = listOrderMessages(provider, "ord-msg-1");
    expect(listed.unreadCount).toBe(1);
    readOrderMessages(provider, "ord-msg-1");
    expect(listOrderMessages(provider, "ord-msg-1").unreadCount).toBe(0);
  });

  it("küfür ve telefon block (nedeniyle), 3 adet gömlek allow, WhatsApp anma warn", async () => {
    const user = await customer("5550000403");
    seedOrder("ord-msg-2", user.id);
    expect(() => sendOrderMessage(user, "ord-msg-2", { body: "siktir et bunu" })).toThrow(ApiError);
    try {
      sendOrderMessage(user, "ord-msg-2", { body: "0532 111 22 33 ara" });
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).code).toBe("MESSAGE_BLOCKED");
      expect((e as ApiError).message).toContain("telefon");
    }
    const ok = sendOrderMessage(user, "ord-msg-2", { body: "3 adet gömlek bırakacağım" });
    expect(ok.message.body).toContain("gömlek");
    expect(() => sendOrderMessage(user, "ord-msg-2", { body: "WhatsApp'tan yaz" })).toThrow(/başka uygulamaya/);
    const warn = sendOrderMessage(user, "ord-msg-2", { body: "WhatsApp kullanmıyorum, burada konuşalım mı?" });
    expect(warn.warning).toBe(true);
    expect(listOrderMessages(user, "ord-msg-2").messages.some((m) => m.body.includes("siktir"))).toBe(false);
  });

  it("aynı mesajı raporlar, ikinci rapor 409, silince yer tutar", async () => {
    const user = await customer("5550000404");
    const provider = loadUser("elif")!;
    seedOrder("ord-msg-3", user.id);
    const sent = sendOrderMessage(provider, "ord-msg-3", { body: "Kapıda 10 dakika beklerim." });
    reportOrderMessage(user, "ord-msg-3", sent.message.id, "Uygunsuz ton.");
    expect(() => reportOrderMessage(user, "ord-msg-3", sent.message.id, "Yine bildiriyorum.")).toThrow(
      ApiError,
    );
    const gone = deleteOrderMessage(provider, "ord-msg-3", sent.message.id);
    expect(gone.message.deleted).toBe(true);
    expect(gone.message.body).toBe("Bu mesaj kaldırıldı");
    expect(() => deleteOrderMessage(user, "ord-msg-3", sent.message.id)).toThrow(ApiError);
  });

  it("dakika limitini keser", async () => {
    const user = await customer("5550000405");
    seedOrder("ord-msg-4", user.id);
    for (let i = 0; i < MSG_PER_MINUTE; i++) {
      sendOrderMessage(user, "ord-msg-4", { body: `Saat dilimi ${i} uygun mu acaba?` });
    }
    expect(() => sendOrderMessage(user, "ord-msg-4", { body: "Bir mesaj daha." })).toThrow(ApiError);
    try {
      sendOrderMessage(user, "ord-msg-4", { body: "Bir mesaj daha." });
    } catch (e) {
      expect((e as ApiError).code).toBe("MESSAGE_RATE_LIMITED");
    }
  });

  it("Y-N12: engellenen mesajlar dakika limitine sayılmaz", async () => {
    const user = await customer("5550000407");
    seedOrder("ord-msg-6", user.id);
    for (let i = 0; i < MSG_PER_MINUTE; i++) {
      expect(() => sendOrderMessage(user, "ord-msg-6", { body: `salak ${i}` })).toThrow(
        expect.objectContaining({ code: "MESSAGE_BLOCKED" }),
      );
    }
    expect(sendOrderMessage(user, "ord-msg-6", { body: "Pardon, yarın 10:00 uygun mu?" }).message.id).toBeTruthy();
  });

  it("Y-N12: iptal/red edilmiş siparişe yeni mesaj yok, konuşma kapalı görünür", async () => {
    const user = await customer("5550000408");
    seedOrder("ord-msg-7", user.id);
    sendOrderMessage(user, "ord-msg-7", { body: "Kapıda olacağım." });
    db().prepare(`UPDATE orders SET status = 'rejected' WHERE id = ?`).run("ord-msg-7");
    expect(() => sendOrderMessage(user, "ord-msg-7", { body: "Neden reddettin?" })).toThrow(
      expect.objectContaining({ code: "CONVERSATION_CLOSED" }),
    );
    const thread = listOrderMessages(user, "ord-msg-7");
    expect(thread.conversation.status).toBe("closed");
    expect(thread.messages).toHaveLength(1);
  });

  it("gelen kutusu yalnız sipariş taraflarını listeler", async () => {
    const user = await customer("5550000406");
    seedOrder("ord-msg-inbox", user.id);
    sendOrderMessage(user, "ord-msg-inbox", { body: "Kapıda 18 gibi olur muyum?" });
    const inbox = listMessageInbox(user);
    expect(inbox.threads.some((t) => t.orderId === "ord-msg-inbox")).toBe(true);
    const thread = inbox.threads.find((t) => t.orderId === "ord-msg-inbox");
    expect(thread?.preview).toContain("Kapıda");
    // Başlık: "KL-… · paket"; iç id veya paket kimliği görünmez.
    expect(thread?.title).not.toContain("ord-msg-inbox");
    expect(thread?.title).not.toMatch(/Sipariş · (yikama|katlama|tam)/);
    expect(inboxTitle({ package_id: "katlama", public_code: "KL-4821" })).toBe("KL-4821 · Yıkama + katlama");
  });
});
