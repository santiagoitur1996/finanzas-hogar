import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email("Escribe un correo válido.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Escribe tu contraseña."),
});

export const signupSchema = z.object({
  email: emailSchema,
  password: z.string().min(10, "Usa al menos 10 caracteres.").max(72, "Máximo 72 caracteres."),
});

export const displayNameSchema = z.string().trim().min(1, "Escribe tu nombre.").max(60, "Máximo 60 caracteres.");

export const householdSchema = z.object({
  householdName: z.string().trim().min(1, "Ponle nombre a tu hogar.").max(80, "Máximo 80 caracteres."),
  displayName: displayNameSchema,
});

/** Solo rutas internas para evitar redirecciones abiertas. */
export function safeNext(value: FormDataEntryValue | string | null | undefined, fallback = "/inicio"): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : fallback;
}
