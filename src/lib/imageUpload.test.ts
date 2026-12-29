import { describe, expect, it } from "vitest";
import { fitWithin, UPLOAD_MAX_SIDE } from "@/lib/imageUpload";

describe("fitWithin", () => {
  it("telefon fotoğrafını en uzun kenar 1600 olacak şekilde küçültür, oranı korur", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: UPLOAD_MAX_SIDE, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: UPLOAD_MAX_SIDE });
    expect(fitWithin(8064, 6048)).toEqual({ width: 1600, height: 1200 });
  });

  it("zaten küçük görsele dokunmaz", () => {
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it("aşırı ince görselde kenar 1'in altına inmez", () => {
    expect(fitWithin(20000, 3)).toEqual({ width: 1600, height: 1 });
  });
});
