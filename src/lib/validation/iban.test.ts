import { describe, expect, it } from "vitest";
import { ibanError, maskIban } from "./iban";

describe("TR IBAN", () => {
  it("geçerli IBAN'ı boşluklu veya bitişik kabul eder", () => {
    expect(ibanError("TR33 0006 1005 1978 6457 8413 26")).toBeNull();
    expect(ibanError("tr330006100519786457841326")).toBeNull();
  });

  it("biçim ve kontrol hanesi hatalarını Türkçe söyler", () => {
    expect(ibanError("")).toMatch(/gerekli/);
    expect(ibanError("DE89370400440532013000")).toMatch(/TR ile/);
    expect(ibanError("TR33 0006 1005")).toMatch(/26 karakter/);
    expect(ibanError("TR34 0006 1005 1978 6457 8413 26")).toMatch(/geçersiz/);
  });

  it("maskeler", () => {
    expect(maskIban("TR33 0006 1005 1978 6457 8413 26")).toBe("TR33 •••• 1326");
  });
});
