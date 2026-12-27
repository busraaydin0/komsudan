import { ApiError } from "@/lib/errors";
import { JSON_BODY_MAX, readBodyLimited } from "@/lib/http/body";
import { z } from "zod";
import { tr } from "zod/v4/locales";

// Özel mesaj verilmemiş alanlarda bile kullanıcı İngilizce zod metni görmesin.
z.config(tr());

/** Boyut sınırlı JSON okuma (64 KB). Boş gövde → `{}`; bozuk JSON → 400. */
export async function readJson(req: Request): Promise<unknown> {
  const bytes = await readBodyLimited(req, JSON_BODY_MAX);
  try {
    const text = new TextDecoder().decode(bytes);
    return text.trim() ? (JSON.parse(text) as unknown) : {};
  } catch {
    throw new ApiError(400, "JSON bekleniyor.", "VALIDATION_ERROR");
  }
}

export async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  return parseValue(await readJson(req), schema);
}

export function parseValue<T>(raw: unknown, schema: z.ZodType<T>): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? "Geçersiz istek.";
    throw new ApiError(400, message, "VALIDATION_ERROR");
  }
  return result.data;
}
