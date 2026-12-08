/** Lee campos de FormData como strings (checkbox → boolean). */
export function readForm<T extends string>(formData: FormData, fields: readonly T[]): Record<T, string> {
  return Object.fromEntries(fields.map((f) => [f, String(formData.get(f) ?? "")])) as Record<T, string>;
}

export function readCheckbox(formData: FormData, name: string): boolean {
  const v = formData.get(name);
  return v === "on" || v === "true";
}
