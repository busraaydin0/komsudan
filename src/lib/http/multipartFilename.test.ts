import { describe, expect, it } from "vitest";
import { stripMultipartFilenameStar } from "./multipartFilename";

const BOUNDARY = "----WebKitFormBoundaryABC";
const CT = `multipart/form-data; boundary=${BOUNDARY}`;

function body(disposition: string, payload = "xxxx") {
  return Buffer.from(
    `--${BOUNDARY}\r\n` +
      `Content-Disposition: ${disposition}\r\n` +
      "Content-Type: image/jpeg\r\n\r\n" +
      `${payload}\r\n` +
      `--${BOUNDARY}--\r\n`,
  );
}

describe("iOS filename* multipart", () => {
  it("filename* varken undici formData düşer; başlık temizlenince okunur", async () => {
    const raw = body('form-data; name="file"; filename="IMG_0001.jpg"; filename*=UTF-8\'\'IMG_0001.jpg');
    await expect(
      new Response(raw, { headers: { "content-type": CT } }).formData(),
    ).rejects.toThrow(/FormData/);

    const clean = stripMultipartFilenameStar(raw, CT);
    const form = await new Response(Buffer.from(clean), { headers: { "content-type": CT } }).formData();
    const file = form.get("file");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("IMG_0001.jpg");
    expect(await (file as File).text()).toBe("xxxx");
  });

  it("yalnız filename* olsa da gövde okunur", async () => {
    const raw = body('form-data; name="file"; filename*=utf-8\'\'foto%20kapı.jpg');
    const clean = stripMultipartFilenameStar(raw, CT);
    const form = await new Response(Buffer.from(clean), { headers: { "content-type": CT } }).formData();
    expect(form.get("file")).toBeInstanceOf(File);
  });

  it("filename* yoksa baytlar aynı kalır", () => {
    const raw = body('form-data; name="file"; filename="a.jpg"');
    const clean = stripMultipartFilenameStar(raw, CT);
    expect(Buffer.from(clean).equals(raw)).toBe(true);
  });
});
