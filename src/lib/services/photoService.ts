import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { OrderPhotoKind, WorkPhoto } from "@/lib/types";
import { canAddPhotos, isOrderStatus } from "@/lib/status";
import { db, uploadsDir } from "@/lib/db/client";
import { ApiError } from "@/lib/errors";
import { setUserAvatar } from "@/lib/db/auth";
import type { AuthUser } from "@/lib/auth/types";
import { canSeeOrder, type OrderPartyRow } from "@/lib/orders/orderAuth";
import { countOrderPhotos, insertOrderPhoto, listOrderPhotoRows } from "@/lib/db/orderPhotos";
import { readBodyLimited } from "@/lib/http/body";
import { stripMultipartFilenameStar } from "@/lib/http/multipartFilename";
import { stripImageMetadata } from "./imageMetadata";
import { logger } from "@/lib/logger";

export const PHOTO_MAX = 4;
export const PORTFOLIO_MAX = 16;
export const PHOTO_BYTES = 2.5 * 1024 * 1024;

type OrderPhotoRow = {
  id: string;
  order_id: string;
  provider_id: string;
  mime: string;
  ext: string;
  created_at: string;
};

type GalleryRow = {
  id: string;
  provider_id: string;
  order_id: string | null;
  review_id: string | null;
  kind: string;
  mime: string;
  ext: string;
  created_at: string;
};

function toPhoto(id: string, createdAt: string, kind?: string): WorkPhoto {
  return { id, url: `/api/photos/${id}`, createdAt, kind };
}

function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

/** Tür (magic byte) ve boyut kontrolü; yazmadan önce, ör. yorum kaydından önce çağrılabilir. */
export function assertPhotoBuffer(buf: Buffer) {
  const kind = sniff(buf);
  if (!kind) throw new ApiError(400, "Yalnızca JPEG, PNG veya WebP.", "VALIDATION_ERROR");
  if (buf.length > PHOTO_BYTES) throw new ApiError(400, "Fotoğraf 2,5 MB’ı geçemesin.", "VALIDATION_ERROR");
  return kind;
}

const MULTIPART_SLACK = 64 * 1024;

function uploadLimit(files: number) {
  return Math.ceil(PHOTO_BYTES * files * 1.1 + MULTIPART_SLACK);
}

/** Gövde belleğe alınmadan önce: Content-Length sınırı aşıyorsa 413. */
export function assertUploadSize(req: Request, files = 1) {
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > uploadLimit(files)) {
    throw new ApiError(413, "Fotoğraf 2,5 MB’ı geçemesin.", "PAYLOAD_TOO_LARGE");
  }
}

/** Gövdeyi sınırlı okur (Content-Length yoksa / yalansa bile kesilir). */
async function readUploadBytes(req: Request, files: number): Promise<Uint8Array> {
  try {
    return await readBodyLimited(req, uploadLimit(files));
  } catch (e) {
    if (e instanceof ApiError && e.status === 413) {
      throw new ApiError(413, "Fotoğraf 2,5 MB’ı geçemesin.", "PAYLOAD_TOO_LARGE");
    }
    throw e;
  }
}

/** multipart olmayan veya bozuk gövdede TypeError yerine 400. Gövde boyutu `files` fotoğrafla sınırlı. */
export async function readFormData(req: Request, files = 1): Promise<FormData> {
  const bytes = await readUploadBytes(req, files);
  const contentType = req.headers.get("content-type") ?? "";
  try {
    const clean = stripMultipartFilenameStar(bytes, contentType);
    return await new Response(Buffer.from(clean), {
      headers: { "content-type": contentType },
    }).formData();
  } catch (err) {
    // Telefon/tarayıcıya özgü multipart sorunlarını loglardan görebilmek için (içerik loglanmaz).
    logger.warn(
      { err, contentType: contentType.split(";")[0], bytes: bytes.byteLength, declared: req.headers.get("content-length") },
      "multipart çözülemedi",
    );
    throw new ApiError(400, "Fotoğraf gönderilemedi. Tekrar dene; olmazsa uygulamayı yenile.", "VALIDATION_ERROR");
  }
}

function writeFile(buf: Buffer) {
  const kind = assertPhotoBuffer(buf);
  // EXIF/GPS, XMP, IPTC diske yazılmadan silinir (portföy fotoğrafı herkese açık; kapı fotoğrafı konum içerir).
  const clean = stripImageMetadata(buf, kind.mime);
  const id = randomUUID().slice(0, 12);
  fs.writeFileSync(path.join(/*turbopackIgnore: true*/ uploadsDir(), `${id}.${kind.ext}`), clean);
  return { id, ...kind, now: new Date().toISOString() };
}

function unlinkPhotoFile(id: string, ext: string) {
  const file = path.join(/*turbopackIgnore: true*/ uploadsDir(), `${id}.${ext}`);
  if (fs.existsSync(/*turbopackIgnore: true*/ file)) fs.unlinkSync(/*turbopackIgnore: true*/ file);
}

export async function parsePhotoUpload(req: Request) {
  assertUploadSize(req);
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("multipart/form-data")) {
    const form = await readFormData(req);
    const f = form.get("file");
    if (!(f instanceof File) || f.size === 0) throw new ApiError(400, "Fotoğraf seç.", "VALIDATION_ERROR");
    const kindRaw = String(form.get("kind") ?? "").trim();
    return { buf: Buffer.from(await f.arrayBuffer()), kind: kindRaw || undefined };
  }
  const buf = Buffer.from(await readUploadBytes(req, 1));
  if (!buf.length) throw new ApiError(400, "Fotoğraf seç.", "VALIDATION_ERROR");
  return { buf, kind: undefined as string | undefined };
}

export async function bufferFromUpload(req: Request) {
  return (await parsePhotoUpload(req)).buf;
}

export function photosForOrder(orderId: string): WorkPhoto[] {
  const orderRows = listOrderPhotoRows(orderId);
  const extra = db()
    .prepare(
      "SELECT * FROM gallery_photos WHERE order_id = ? AND kind = 'order' ORDER BY created_at ASC",
    )
    .all(orderId) as GalleryRow[];
  return [
    ...orderRows.map((r) => toPhoto(r.id, r.created_at, r.kind)),
    ...extra.map((r) => toPhoto(r.id, r.created_at, r.kind)),
  ];
}

export function photosForReview(reviewId: string): WorkPhoto[] {
  const rows = db()
    .prepare("SELECT * FROM gallery_photos WHERE review_id = ? ORDER BY created_at ASC")
    .all(reviewId) as GalleryRow[];
  return rows.map((r) => toPhoto(r.id, r.created_at));
}

/** Herkese açık profil: yalnız portföy. Sipariş fotoğrafları (kapı, daire no, hasar) burada yer almaz. */
export function workPhotosForProvider(providerId: string, limit = 12): WorkPhoto[] {
  const rows = db()
    .prepare(
      `SELECT * FROM gallery_photos WHERE provider_id = ? AND kind = 'portfolio'
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(providerId, limit) as GalleryRow[];
  return rows.map((r) => toPhoto(r.id, r.created_at));
}

export function addPhoto(orderId: string, buf: Buffer, kind: OrderPhotoKind = "dropoff"): WorkPhoto {
  const order = db()
    .prepare("SELECT id, provider_id, status FROM orders WHERE id = ?")
    .get(orderId) as { id: string; provider_id: string; status: string } | undefined;
  if (!order) throw new ApiError(404, "Sipariş bulunamadı.", "NOT_FOUND");
  if (!isOrderStatus(order.status) || !canAddPhotos(order.status)) {
    throw new ApiError(409, "Bu aşamada fotoğraf eklenmez.", "PHOTO_NOT_ALLOWED");
  }
  const extra = (
    db()
      .prepare("SELECT COUNT(*) AS n FROM gallery_photos WHERE order_id = ? AND kind = 'order'")
      .get(orderId) as { n: number }
  ).n;
  if (countOrderPhotos(orderId) + extra >= PHOTO_MAX) {
    throw new ApiError(409, `En fazla ${PHOTO_MAX} fotoğraf.`, "PHOTO_LIMIT");
  }
  const file = writeFile(buf);
  insertOrderPhoto({
    id: file.id,
    order_id: orderId,
    provider_id: order.provider_id,
    mime: file.mime,
    ext: file.ext,
    created_at: file.now,
    kind,
  });
  return toPhoto(file.id, file.now, kind);
}

export function addPortfolioPhoto(ownerId: string, buf: Buffer): WorkPhoto {
  const exists = db().prepare("SELECT id FROM users WHERE id = ?").get(ownerId);
  if (!exists) throw new ApiError(404, "Hesap bulunamadı.", "NOT_FOUND");
  const n = (
    db()
      .prepare("SELECT COUNT(*) AS n FROM gallery_photos WHERE provider_id = ? AND kind = 'portfolio'")
      .get(ownerId) as { n: number }
  ).n;
  if (n >= PORTFOLIO_MAX) throw new ApiError(409, `En fazla ${PORTFOLIO_MAX} iş fotoğrafı.`, "PHOTO_LIMIT");
  const file = writeFile(buf);
  db()
    .prepare(
      `INSERT INTO gallery_photos (id, provider_id, order_id, review_id, kind, mime, ext, created_at)
       VALUES (?, ?, NULL, NULL, 'portfolio', ?, ?, ?)`,
    )
    .run(file.id, ownerId, file.mime, file.ext, file.now);
  return toPhoto(file.id, file.now);
}

export function portfolioForUser(userId: string, limit = 16): WorkPhoto[] {
  const rows = db()
    .prepare(
      `SELECT * FROM gallery_photos WHERE provider_id = ? AND kind = 'portfolio'
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(userId, limit) as GalleryRow[];
  return rows.map((r) => toPhoto(r.id, r.created_at));
}

/** Portföy + avatar satırlarını siler (transaction içinde çağrılır); dosyaları silen fonksiyonu döner. */
export function removeGalleryRowsForUser(userId: string): () => void {
  const rows = db()
    .prepare(
      `SELECT id, ext FROM gallery_photos WHERE provider_id = ? AND kind IN ('portfolio', 'avatar')`,
    )
    .all(userId) as { id: string; ext: string }[];
  db()
    .prepare(`DELETE FROM gallery_photos WHERE provider_id = ? AND kind IN ('portfolio', 'avatar')`)
    .run(userId);
  return () => {
    for (const row of rows) unlinkPhotoFile(row.id, row.ext);
  };
}

export function deletePortfolioPhoto(userId: string, photoId: string) {
  const row = db()
    .prepare(
      `SELECT id, ext FROM gallery_photos WHERE id = ? AND provider_id = ? AND kind = 'portfolio'`,
    )
    .get(photoId, userId) as { id: string; ext: string } | undefined;
  if (!row) throw new ApiError(404, "Fotoğraf yok.", "NOT_FOUND");
  unlinkPhotoFile(row.id, row.ext);
  db().prepare("DELETE FROM gallery_photos WHERE id = ?").run(row.id);
}

export function setAvatarPhoto(userId: string, buf: Buffer) {
  const exists = db().prepare("SELECT id FROM users WHERE id = ?").get(userId);
  if (!exists) throw new ApiError(404, "Hesap bulunamadı.", "NOT_FOUND");
  const old = db()
    .prepare(`SELECT id, ext FROM gallery_photos WHERE provider_id = ? AND kind = 'avatar'`)
    .all(userId) as { id: string; ext: string }[];
  for (const row of old) unlinkPhotoFile(row.id, row.ext);
  db().prepare(`DELETE FROM gallery_photos WHERE provider_id = ? AND kind = 'avatar'`).run(userId);
  const file = writeFile(buf);
  db()
    .prepare(
      `INSERT INTO gallery_photos (id, provider_id, order_id, review_id, kind, mime, ext, created_at)
       VALUES (?, ?, NULL, NULL, 'avatar', ?, ?, ?)`,
    )
    .run(file.id, userId, file.mime, file.ext, file.now);
  const url = `/api/photos/${file.id}`;
  setUserAvatar(userId, url);
  return url;
}

export function addReviewPhoto(reviewId: string, buf: Buffer): WorkPhoto {
  const review = db()
    .prepare("SELECT id, provider_id FROM reviews WHERE id = ?")
    .get(reviewId) as { id: string; provider_id: string } | undefined;
  if (!review) throw new ApiError(404, "Yorum bulunamadı.", "NOT_FOUND");
  const n = photosForReview(reviewId).length;
  if (n >= PHOTO_MAX) throw new ApiError(409, `Yoruma en fazla ${PHOTO_MAX} fotoğraf.`, "PHOTO_LIMIT");
  const file = writeFile(buf);
  db()
    .prepare(
      `INSERT INTO gallery_photos (id, provider_id, order_id, review_id, kind, mime, ext, created_at)
       VALUES (?, ?, NULL, ?, 'review', ?, ?, ?)`,
    )
    .run(file.id, review.provider_id, reviewId, file.mime, file.ext, file.now);
  return toPhoto(file.id, file.now);
}

/**
 * Sipariş fotoğrafı (order_photos veya gallery kind='order') yalnız siparişi görebilene döner,
 * diğerlerine yokmuş gibi (undefined → 404). Portföy, avatar ve yorum fotoğrafları herkese açık.
 */
export function readPhoto(
  id: string,
  viewer: AuthUser | null,
): { buf: Buffer; mime: string; isPrivate: boolean } | undefined {
  const order = db().prepare("SELECT * FROM order_photos WHERE id = ?").get(id) as
    | OrderPhotoRow
    | undefined;
  const gallery = order
    ? null
    : (db().prepare("SELECT * FROM gallery_photos WHERE id = ?").get(id) as GalleryRow | undefined);
  const row = order ?? gallery;
  if (!row) return undefined;
  const orderId = order ? order.order_id : gallery?.kind === "order" ? gallery.order_id : null;
  const isPrivate = Boolean(order) || gallery?.kind === "order";
  if (isPrivate) {
    const party = orderId
      ? (db().prepare("SELECT user_id, provider_id FROM orders WHERE id = ?").get(orderId) as
          | OrderPartyRow
          | undefined)
      : undefined;
    if (!viewer || !party || !canSeeOrder(viewer, party)) return undefined;
  }
  const file = path.join(/*turbopackIgnore: true*/ uploadsDir(), `${row.id}.${row.ext}`);
  if (!fs.existsSync(/*turbopackIgnore: true*/ file)) return undefined;
  return { buf: fs.readFileSync(/*turbopackIgnore: true*/ file), mime: row.mime, isPrivate };
}
