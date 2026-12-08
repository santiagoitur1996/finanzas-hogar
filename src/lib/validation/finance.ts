import { z } from "zod";
import { ACCOUNT_TYPES } from "@/lib/finance/accounts";
import { parseCents } from "@/lib/finance/money";
import { FREQUENCIES } from "@/lib/finance/recurrence";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");

/** Monto capturado como texto ("1,234.50") → centavos. */
export const centsField = (opts: { positive?: boolean; allowZero?: boolean } = {}) =>
  z.string().trim().min(1, "Escribe un monto.").transform((v, ctx) => {
    try {
      const cents = parseCents(v);
      if (opts.positive && (cents < 0 || (!opts.allowZero && cents === 0))) {
        ctx.addIssue({ code: "custom", message: "El monto debe ser mayor a cero." });
        return z.NEVER;
      }
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Monto inválido." });
      return z.NEVER;
    }
  });

const optionalText = (max: number) =>
  z.string().trim().max(max, `Máximo ${max} caracteres.`).transform((v) => (v === "" ? null : v));

const uuid = z.string().uuid("Selecciona una opción.");
const optionalUuid = z.string().transform((v) => (v === "" ? null : v)).pipe(z.string().uuid().nullable());

export const accountSchema = z.object({
  name: z.string().trim().min(1, "Ponle nombre a la cuenta.").max(60),
  institution: optionalText(60),
  type: z.enum(ACCOUNT_TYPES, "Elige el tipo de cuenta."),
  visibility: z.enum(["shared", "private"]),
  openingBalance: centsField({ positive: true, allowZero: true }),
  openingDate: isoDate,
  isLiquid: z.boolean(),
  annualYield: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        ctx.addIssue({ code: "custom", message: "Rendimiento entre 0 y 100 %." });
        return z.NEVER;
      }
      return Math.round(n * 100); // puntos base
    }),
});

export const accountUpdateSchema = accountSchema.pick({ name: true, institution: true, visibility: true, isLiquid: true, annualYield: true });

export const transactionSchema = z.object({
  kind: z.enum(["expense", "income"]),
  amount: centsField({ positive: true }),
  accountId: uuid,
  categoryId: optionalUuid,
  date: isoDate,
  merchant: optionalText(80),
  description: optionalText(200),
  isRefund: z.boolean(),
});

export const transferSchema = z
  .object({
    amount: centsField({ positive: true }),
    fromAccountId: uuid,
    toAccountId: uuid,
    date: isoDate,
    description: optionalText(200),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, { message: "Elige dos cuentas distintas.", path: ["toAccountId"] });

export const reconcileSchema = z.object({
  accountId: uuid,
  bankBalance: centsField({ positive: true, allowZero: true }),
  date: isoDate,
});

export const recurringSchema = z
  .object({
    type: z.enum(["income", "expense"]),
    description: z.string().trim().min(1, "Describe el concepto.").max(80),
    amount: centsField({ positive: true }),
    accountId: uuid,
    categoryId: optionalUuid,
    frequency: z.enum(FREQUENCIES),
    startDate: isoDate,
    endDate: z.string().transform((v) => (v === "" ? null : v)).pipe(isoDate.nullable()),
    dayOfMonth: z.coerce.number().int().min(1).max(31).nullable(),
    secondDay: z.coerce.number().int().min(1).max(31).nullable(),
    certainty: z.enum(["confirmed", "expected"]),
  })
  .refine((v) => v.frequency !== "semimonthly" || (v.dayOfMonth && v.secondDay && v.dayOfMonth < v.secondDay), {
    message: "Indica dos días distintos (ej. 15 y 31).",
    path: ["secondDay"],
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { message: "La fecha final es anterior al inicio.", path: ["endDate"] });

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Escribe un nombre.").max(40),
  kind: z.enum(["income", "expense"]),
  parentId: optionalUuid,
  nature: z.enum(["essential", "discretionary", "extraordinary"]).nullable(),
});
