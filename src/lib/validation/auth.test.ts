import { describe, expect, it } from "vitest";
import { safeNext, signupSchema } from "./auth";

describe("safeNext (evita redirecciones abiertas)", () => {
  it.each([
    ["/invitacion/abc", "/invitacion/abc"],
    ["//evil.com", "/inicio"],
    ["/\\evil.com", "/inicio"],
    ["https://evil.com", "/inicio"],
    [null, "/inicio"],
  ])("%s → %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});

describe("signupSchema", () => {
  it("normaliza el correo y exige contraseña de 10+", () => {
    expect(signupSchema.safeParse({ email: " Ana@Mail.com ", password: "1234567890" }).data?.email).toBe("ana@mail.com");
    expect(signupSchema.safeParse({ email: "ana@mail.com", password: "corta" }).success).toBe(false);
  });
});
