import { fail } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { requireAccount } from "@/lib/auth/routeAccount";
import { addReviewPhoto, assertPhotoBuffer, assertUploadSize, readFormData } from "@/lib/services/photoService";
import { createReview, reviewForOrder } from "@/lib/services/reviewService";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const MAX_REVIEW_PHOTOS = 4;

function formNumber(form: FormData, key: string): number | undefined {
  const raw = form.get(key);
  if (raw == null || String(raw).trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function formRepeat(form: FormData): boolean | undefined {
  const raw = String(form.get("wouldRepeat") ?? "").trim().toLowerCase();
  if (raw === "1" || raw === "true" || raw === "yes") return true;
  if (raw === "0" || raw === "false" || raw === "no") return false;
  return undefined;
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireAuth(req);
    const { id } = await ctx.params;
    assertUploadSize(req, MAX_REVIEW_PHOTOS);
    const form = await readFormData(req);
    const rating = Number(form.get("rating"));
    const body = String(form.get("body") ?? "");
    // Fotoğraflar yorumdan ÖNCE doğrulanır: geçersiz foto yüzünden yarım kayıt (400 sonra 409) olmasın.
    const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    const buffers: Buffer[] = [];
    for (const file of files.slice(0, MAX_REVIEW_PHOTOS)) {
      const buf = Buffer.from(await file.arrayBuffer());
      assertPhotoBuffer(buf);
      buffers.push(buf);
    }
    const review = createReview(user, id, {
      rating,
      body,
      quality: formNumber(form, "quality"),
      timeliness: formNumber(form, "timeliness"),
      communication: formNumber(form, "communication"),
      wouldRepeat: formRepeat(form),
    });
    for (const buf of buffers) addReviewPhoto(review.id, buf);
    return Response.json({ review: reviewForOrder(id) }, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAccount();
    const { id } = await ctx.params;
    const review = reviewForOrder(id);
    if (!review) throw new ApiError(404, "Yorum bulunamadı.", "NOT_FOUND");
    return Response.json({ review });
  } catch (e) {
    return fail(e);
  }
}
