import { fail } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { buildAccountExport, exportFileName } from "@/lib/services/accountExportService";

export const dynamic = "force-dynamic";

/** KVKK md. 11: kendi verini JSON dosyası olarak indir (saatte 3). */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = JSON.stringify(buildAccountExport(user), null, 2);
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFileName()}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
