/**
 * iOS Safari, multipart yüklemede RFC 5987 `filename*` yazar.
 * Node 22 undici bunu çözemez: "Failed to parse body as FormData."
 * Yalnız parça başlıklarından `filename*` silinir; dosya baytına dokunulmaz.
 */
export function stripMultipartFilenameStar(bytes: Uint8Array, contentType: string): Uint8Array {
  const boundary = multipartBoundary(contentType);
  if (!boundary || bytes.byteLength === 0) return bytes;
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const delim = Buffer.from(`--${boundary}`);
  let start = buf.indexOf(delim);
  if (start < 0) return bytes;
  const out: Buffer[] = [buf.subarray(0, start)];
  while (start >= 0) {
    const next = buf.indexOf(delim, start + delim.length);
    const part = next < 0 ? buf.subarray(start) : buf.subarray(start, next);
    out.push(rewritePartHeaders(part));
    if (next < 0) break;
    start = next;
  }
  return Buffer.concat(out);
}

export function multipartBoundary(contentType: string): string | null {
  const m = /(?:^|;)\s*boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const raw = (m?.[1] ?? m?.[2] ?? "").trim();
  return raw || null;
}

function rewritePartHeaders(part: Buffer): Buffer {
  const crlf = part.indexOf("\r\n\r\n");
  const lf = crlf < 0 ? part.indexOf("\n\n") : -1;
  const headerEnd = crlf >= 0 ? crlf : lf;
  if (headerEnd < 0) return part;
  const headers = part.subarray(0, headerEnd).toString("latin1");
  if (!/filename\*/i.test(headers)) return part;
  const rewritten = headers.replace(/;\s*filename\*\s*=\s*[^;\r\n]*/gi, () =>
    /(?:^|;)\s*filename\s*=/i.test(headers) ? "" : '; filename="photo.jpg"',
  );
  return Buffer.concat([Buffer.from(rewritten, "latin1"), part.subarray(headerEnd)]);
}
