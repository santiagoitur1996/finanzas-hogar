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

// ---------------------------------------------------------------------------
// Tarjetas y MSI (H3)
// ---------------------------------------------------------------------------
const optionalCents = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    try {
      const cents = parseCents(v);
      if (cents < 0) throw new Error();
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Monto inválido." });
      return z.NEVER;
    }
  });

const percentToBp = (max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > max) {
        ctx.addIssue({ code: "custom", message: `Entre 0 y ${max} %.` });
        return z.NEVER;
      }
      return Math.round(n * 100);
    });

export const cardDetailsSchema = z
  .object({
    accountId: uuid,
    // Solo los últimos 4 dígitos: nunca el número completo, CVV ni NIP.
    last4: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .pipe(z.string().regex(/^\d{4}$/, "Solo los últimos 4 dígitos.").nullable()),
    creditLimit: centsField({ positive: true }),
    statementDay: z.coerce.number("Indica el día de corte.").int().min(1, "Día entre 1 y 31.").max(31, "Día entre 1 y 31."),
    paymentDueDays: z.coerce.number().int().min(1, "Entre 1 y 60 días.").max(60, "Entre 1 y 60 días."),
    annualFee: optionalCents,
    annualFeeMonth: z
      .string()
      .transform((v) => (v === "" ? null : Number(v)))
      .pipe(z.number().int().min(1).max(12).nullable()),
    interestRate: percentToBp(500),
    benefits: optionalText(500),
  })
  .refine((v) => !v.annualFee || v.annualFeeMonth, { message: "Indica en qué mes se cobra.", path: ["annualFeeMonth"] });

export const statementSchema = z
  .object({
    accountId: uuid,
    closingDate: isoDate,
    dueDate: isoDate,
    statementBalance: centsField(),
    noInterestPayment: centsField({ positive: true, allowZero: true }),
    minimumPayment: optionalCents,
  })
  .refine((v) => v.dueDate > v.closingDate, { message: "La fecha límite debe ser posterior al corte.", path: ["dueDate"] })
  .refine((v) => v.minimumPayment == null || v.minimumPayment <= v.noInterestPayment, {
    message: "El mínimo no puede ser mayor que el pago para no generar intereses.",
    path: ["minimumPayment"],
  });

export const MSI_MONTHS = [3, 6, 9, 10, 12, 13, 15, 18, 20, 24, 36, 48] as const;
const months = z.coerce.number("Elige los meses.").int().min(2, "Al menos 2 meses.").max(48, "Máximo 48 meses.");

/** MSI que ya existía al registrar la tarjeta (su saldo ya está en la deuda inicial). */
export const existingMsiSchema = z
  .object({
    cardId: uuid,
    concept: z.string().trim().min(1, "Describe la compra.").max(80),
    merchant: optionalText(80),
    originalAmount: centsField({ positive: true }),
    months,
    paidCount: z.coerce.number("Indica cuántas llevas pagadas.").int().min(0, "No puede ser negativo."),
    purchaseDate: z.string().transform((v) => (v === "" ? null : v)).pipe(isoDate.nullable()),
  })
  .refine((v) => v.paidCount < v.months, { message: "Si ya pagaste todas, el MSI terminó: no hace falta registrarlo.", path: ["paidCount"] });

export const payoffSchema = z.object({ planId: uuid, date: isoDate });

export const msiPurchaseSchema = z.object({ months, concept: optionalText(80) });

// ---------------------------------------------------------------------------
// Metas, luna de miel y ajustes de Safe to Spend (H4)
// ---------------------------------------------------------------------------
export const GOAL_TYPE_VALUES = ["honeymoon", "wedding", "emergency", "travel", "purchase", "investment", "other"] as const;

export const goalSchema = z
  .object({
    name: z.string().trim().min(1, "Ponle nombre a la meta.").max(60),
    type: z.enum(GOAL_TYPE_VALUES, "Elige el tipo de meta."),
    targetAmount: centsField({ positive: true }),
    startDate: isoDate,
    deadline: isoDate,
    priority: z.coerce.number().int().min(1).max(5),
    isShared: z.boolean(),
  })
  .refine((v) => v.deadline > v.startDate, { message: "La fecha límite debe ser posterior al inicio.", path: ["deadline"] });

export const allocationSchema = z.object({
  goalId: uuid,
  accountId: uuid,
  direction: z.enum(["in", "out"]),
  amount: centsField({ positive: true }),
  date: isoDate,
  note: optionalText(120),
});

export const contributionPlanSchema = z
  .object({
    goalId: uuid,
    accountId: uuid,
    amount: centsField({ positive: true }),
    frequency: z.enum(FREQUENCIES),
    startDate: isoDate,
    dayOfMonth: z.coerce.number().int().min(1).max(31).nullable(),
    secondDay: z.coerce.number().int().min(1).max(31).nullable(),
  })
  .refine((v) => v.frequency !== "semimonthly" || (v.dayOfMonth && v.secondDay && v.dayOfMonth < v.secondDay), {
    message: "Indica dos días distintos (ej. 15 y 31).",
    path: ["secondDay"],
  });

export const externalContributionSchema = z.object({
  goalId: uuid,
  contributorName: z.string().trim().min(1, "¿Quién aporta?").max(60),
  amount: centsField({ positive: true }),
  date: isoDate,
  status: z.enum(["promised", "received"]),
  note: optionalText(120),
});

export const TRIP_CURRENCIES = ["MXN", "USD", "EUR", "ZAR", "NAD", "SAR", "TRY", "MUR"] as const;

/** Tipo de cambio MXN por unidad, hasta 8 decimales, como texto (sin flotantes). */
export const rateField = z
  .string()
  .trim()
  .transform((v) => v.replace(",", "."))
  .refine((v) => /^\d{1,6}(\.\d{1,8})?$/.test(v) && Number(v) > 0, "Tipo de cambio inválido (ej. 18.25).");

export const tripItemSchema = z
  .object({
    goalId: uuid,
    destination: z.string().trim().min(1, "Indica el destino.").max(60),
    category: z.enum(["flight", "hotel", "safari", "activity", "transport", "food", "insurance", "visa", "other"]),
    supplier: optionalText(80),
    currency: z.enum(TRIP_CURRENCIES),
    amount: centsField({ positive: true }),
    fxRate: z.string().trim(),
    status: z.enum(["estimated", "quoted", "booked", "paid"]),
    paymentDueDate: z.string().transform((v) => (v === "" ? null : v)).pipe(isoDate.nullable()),
    cancellationPolicy: optionalText(300),
    notes: optionalText(300),
  })
  .transform((v, ctx) => {
    if (v.currency === "MXN") return { ...v, fxRate: "1" };
    const r = rateField.safeParse(v.fxRate);
    if (!r.success) {
      ctx.addIssue({ code: "custom", message: "Tipo de cambio inválido (ej. 18.25).", path: ["fxRate"] });
      return z.NEVER;
    }
    return { ...v, fxRate: r.data };
  });

export const tripPaymentSchema = z.object({
  itemId: uuid,
  accountId: uuid,
  amount: centsField({ positive: true }),
  amountMxn: z.string(),
  date: isoDate,
  fromGoal: z.boolean(),
});

export const fxRateSchema = z.object({
  currency: z.enum(["USD", "EUR", "ZAR", "NAD", "SAR", "TRY", "MUR"]),
  rate: rateField,
  date: isoDate,
  source: optionalText(60),
});

export const settingsSchema = z.object({
  buffer: centsField({ positive: true, allowZero: true }),
  horizonDays: z.coerce.number().int().min(14, "Entre 14 y 120 días.").max(120, "Entre 14 y 120 días."),
  contingency: z.coerce.number().min(0, "Entre 0 y 30 %.").max(30, "Entre 0 y 30 %."),
});

// ---------------------------------------------------------------------------
// Importación (H5): el navegador manda filas ya normalizadas; aquí se validan de nuevo.
// ---------------------------------------------------------------------------
const col = z.number().int().min(0).max(200);
export const importMappingSchema = z.object({
  headerRow: z.number().int().min(0).max(1000).nullable(),
  date: col,
  description: col,
  amount: col.nullable(),
  debit: col.nullable(),
  credit: col.nullable(),
  dateOrder: z.enum(["dmy", "mdy", "ymd"]),
  invertSign: z.boolean(),
});

const importedRow = z.object({
  line: z.number().int().min(1),
  date: isoDate,
  amount: z.number().int().refine((v) => v !== 0 && Math.abs(v) < 1e14, "Monto inválido."),
  description: z.string().max(200),
});

export const importAnalyzeSchema = z.object({
  accountId: uuid,
  rows: z.array(importedRow).min(1, "El archivo no tiene movimientos reconocibles.").max(5000, "Máximo 5,000 movimientos por importación."),
});

export const importConfirmSchema = z.object({
  accountId: uuid,
  fileName: z.string().trim().min(1).max(120),
  mapping: importMappingSchema,
  rows: z
    .array(
      importedRow.extend({
        kind: z.enum(["income", "expense", "transfer"]),
        categoryId: z.string().uuid().nullable(),
        counterpartAccountId: z.string().uuid().nullable(),
        counterpartTxnId: z.string().uuid().nullable(),
        hash: z.string().regex(/^[0-9a-f]{64}$/),
      }),
    )
    .min(1, "Selecciona al menos un movimiento.")
    .max(5000),
});

// ---------------------------------------------------------------------------
// H7 · Plan de quincena e ingresos esperados
// ---------------------------------------------------------------------------
export const payPlanSchema = z
  .object({
    payDay1: z.coerce.number().int().min(1, "Día inválido.").max(31, "Día inválido."),
    payDay2: z.coerce.number().int().min(1, "Día inválido.").max(31, "Día inválido."),
    discretionaryLimit: centsField({ positive: true, allowZero: true }),
    categoryIds: z.array(z.string().uuid()).max(50),
  })
  .refine((v) => v.payDay1 < v.payDay2, { message: "El primer día de pago debe ser menor que el segundo.", path: ["payDay2"] });

export const expectedIncomeSchema = z.object({
  description: z.string().trim().min(1, "¿Qué ingreso es? (ej. Comisión diciembre)").max(80, "Máximo 80 caracteres."),
  amount: centsField({ positive: true }),
  expectedDate: isoDate,
  accountId: uuid,
  categoryId: optionalUuid,
  goalId: optionalUuid,
  /** Repetir cada mes (mismo día) para capturar varios meses de una vez. */
  months: z.coerce.number().int().min(1, "Mínimo 1.").max(12, "Máximo 12 meses."),
});

export const expectedIncomeEditSchema = z.object({
  id: uuid,
  description: z.string().trim().min(1, "Escribe una descripción.").max(80, "Máximo 80 caracteres."),
  amount: centsField({ positive: true }),
  expectedDate: isoDate,
  goalId: optionalUuid,
});

export const confirmExpectedSchema = z.object({
  id: uuid,
  amount: centsField({ positive: true }),
  date: isoDate,
  accountId: uuid,
});
