"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { HIDE_COOKIE, SKIP_COOKIE } from "@/lib/db/onboarding";

const KEYS = new Set(["tarjetas", "msi", "fijos", "ahorrado", "colchon", "pareja"]);
const OPTS = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const, httpOnly: true };

/** Marca un paso como "no aplica" (o lo retoma). Solo es una preferencia de pantalla: no toca datos. */
export async function toggleSkip(formData: FormData) {
  const key = String(formData.get("key"));
  if (!KEYS.has(key)) return;
  const store = await cookies();
  const set = new Set((store.get(SKIP_COOKIE)?.value ?? "").split(",").filter((k) => KEYS.has(k)));
  if (set.has(key)) set.delete(key);
  else set.add(key);
  store.set(SKIP_COOKIE, [...set].join(","), OPTS);
  revalidatePath("/", "layout");
}

export async function setHidden(formData: FormData) {
  const store = await cookies();
  if (formData.get("hidden") === "1") store.set(HIDE_COOKIE, "1", OPTS);
  else store.delete(HIDE_COOKIE);
  revalidatePath("/", "layout");
}
