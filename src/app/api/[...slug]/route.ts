import { fail } from "@/lib/http/response";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Tanımsız /api/* yolları HTML 404 yerine JSON hata zarfı döner. */
function notFound() {
  return fail(new ApiError(404, "Böyle bir API adresi yok.", "NOT_FOUND"));
}

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
