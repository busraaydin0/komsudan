import { getAuth } from "@/lib/auth/middleware";
import { ApiError } from "@/lib/errors";
import { fail } from "@/lib/http/response";
import { readPhoto } from "@/lib/services/photoService";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const photo = readPhoto(id, await getAuth(req));
    if (!photo) throw new ApiError(404, "Fotoğraf yok.", "NOT_FOUND");
    return new Response(new Uint8Array(photo.buf), {
      headers: {
        "Content-Type": photo.mime,
        // Tarayıcı içeriği "tahmin edip" HTML/JS olarak yorumlamasın; tür yükleme sırasında magic byte ile doğrulandı.
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        // Sipariş fotoğrafı (kapı, daire no) paylaşılan önbelleğe girmesin.
        "Cache-Control": photo.isPrivate ? "private, no-store" : "public, max-age=86400, immutable",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
