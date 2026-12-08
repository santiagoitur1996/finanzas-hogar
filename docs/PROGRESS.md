# Registro de avances y decisiones

## 2026-12-08 · H3 Tarjetas y MSI ✅
**Entregado**
- Migración `20261208000003`: `credit_card_details` (solo últimos 4 dígitos; solo el dueño la configura),
  `card_statements`, `installment_plans`, función atómica `create_msi_purchase` (gasto por el total + plan) y
  trigger que impide cambiar monto/tarjeta de una compra a MSI. RLS en todas (tarjeta privada = invisible para la pareja).
- Motor: `msi.ts` (ciclos de corte, calendario, avance, MSI previos por mensualidades pagadas, liquidación anticipada,
  comprometido por mes, curva de liberación, % de ingreso comprometido, simulador MSI vs contado) y `cards.ts`
  (PNGI con prioridad del estado de cuenta, mínimo estimado, ciclo abierto, utilización, próximos pagos, alertas).
- Pantallas: Tarjetas (resumen, utilización, pago para no generar intereses con días restantes), detalle de tarjeta
  (desglose de deuda, próximos pagos 6 meses, MSI, estados de cuenta, datos y anualidad), Meses sin intereses
  (mensualidades del mes, saldo pendiente, gráfica por mes de pago con liberación, planes, MSI previos),
  Simulador "¿Me conviene a meses?". Captura: interruptor "A meses sin intereses" al gastar con tarjeta.
  "Registrar pago" = transferencia prellenada. Alertas y próximo pago en Inicio. Menú "Más" en móvil.

**Verificación**
- 128 pruebas Vitest (100 motor/validación + 28 RLS). Escenario verificado a mano en `cards.test.ts`.
  RLS: la pareja no ve tarjeta privada, sus MSI ni estados de cuenta; solo el dueño configura; MSI solo en tarjetas;
  compra a MSI atómica; monto protegido; borrar la compra borra el plan; un estado de cuenta por corte.
- E2E `e2e/h3.mjs` (11 verificaciones con cifras exactas: deuda 16,500, PNGI 4,000, mínimo 2,625, ciclo abierto 2,500,
  pago como transferencia, estado de cuenta prevalece, liberación, simulador). `h1` y `h2` siguen en verde
  (se corrigió una línea duplicada que rompía `e2e/h2.mjs`).

**Decisiones**
- Compra a MSI = gasto por el total en la fecha de compra (lente de consumo) + calendario de mensualidades
  (lente de flujo de efectivo). Así no hay doble conteo: el pago a la tarjeta sigue siendo transferencia.
- MSI previos se registran sin gasto (ya están en la deuda inicial), a partir de cuántas mensualidades van pagadas.
- El PNGI estimado es transparente ("Estimado"); el capturado del estado de cuenta prevalece ("Estado de cuenta").
- Mínimo estimado con regla simplificada (1.5 % revolvente / 1.25 % de la línea + MSI); el del banco prevalece.
- El simulador no inventa rendimiento: usa la mayor tasa registrada en tus cuentas o la que escribas.

**Pendiente de aceptación (usuario)**: comparar contra un estado de cuenta real con MSI; si una cifra no cuadra al
centavo, se ajusta la regla del ciclo de ese banco.

## 2026-12-08 · H2 Cuentas y movimientos ✅
**Entregado**
- Migración `20261208000002`: cuentas (privadas/compartidas por dueño), categorías con catálogo por defecto
  (24 principales + subcategorías, sembradas al crear el hogar), movimientos, transferencias atómicas
  (`create_transfer`, dos patas ligadas; borrar una borra ambas), reglas recurrentes. RLS en todas.
- Motor: `accounts.ts` (saldos, patrimonio, liquidez, historial mensual, conciliación), `transactions.ts`
  (resumen sin transferencias ni ajustes, reembolsos, tasa de ahorro, naturaleza), `recurrence.ts`
  (semanal, cada 14 días, quincenal con último día, mensual acotado, anual), `categorize.ts`.
- Pantallas: Cuentas (resumen, agrupación disponible/inversiones/deudas, detalle, conciliación, editar, archivar),
  Movimientos (mes, filtros, resumen, ¿en qué se fue?), captura rápida (botón +, chips de categorías frecuentes,
  sugerencia por comercio, cuenta recordada, "guardar y registrar otro"), edición/borrado, Recurrentes,
  Categorías, Inicio con 3 de las 5 preguntas con datos reales y gráfica de patrimonio. Selector Yo/Hogar.

**Verificación**
- 97 pruebas Vitest (78 motor + 19 RLS). Entre ellas: compra con tarjeta + pago = un solo gasto y patrimonio
  sin cambio; transferencias no alteran ingreso/gasto; la pareja no ve cuentas privadas ni sus movimientos;
  nadie crea cuentas a nombre del otro; transferencias solo por función atómica.
- E2E `e2e/h2.mjs` (14 verificaciones con cifras exactas), sin scroll horizontal en móvil; `e2e/h1.mjs` sigue en verde.

**Decisiones**
- Signo único: `amount` = flujo entrante (ver BUSINESS_RULES §2).
- Recurrentes no se autoregistran; solo ocurrencias con fecha ≤ hoy y ≥ saldo inicial.
- Sin tablas `merchant_rules` ni `net_worth_snapshots`: se derivan del historial.
- Cuentas solo en MXN hasta H4 (tipos de cambio).
- Gráficas: serie 1 `#257de0` / `#338ced` (oscuro), línea 2 px, área 10 %, tooltip, tabla accesible.

## 2026-12-08 · H1 Cimientos ✅
**Entregado**
- Proyecto Next.js 16 + TypeScript + Tailwind 4, tema claro/oscuro, navegación móvil (barra inferior) y escritorio (barra lateral).
- Supabase local; migración `20261208000001_households.sql`: hogares, miembros, invitaciones, funciones de autorización y RLS.
- Autenticación (correo + contraseña), creación de hogar, invitación de pareja por enlace (token de un solo uso,
  guardado como hash SHA-256, vence en 7 días, solo válido para el correo invitado, máximo 2 miembros).
- Motor financiero: `money.ts` (centavos, parseo sin flotantes, half-even, tipos de cambio a 8 decimales,
  reparto estilo MSI, formato es-MX) y `dates.ts` (fechas ISO, fin de mes, zona America/Mexico_City).
- CI de GitHub Actions: lint, typecheck, pruebas (incluye Supabase local para RLS) y build.

**Verificación**
- 55 pruebas Vitest en verde (41 motor + 6 validación + 8 RLS: tercero no ve nada, miembro no se asciende,
  invitación ligada al correo, sin inserciones directas, límite de 2 miembros).
- Flujo E2E en navegador: registro → hogar → invitación → la pareja se registra desde el enlace y se une →
  ambos se ven → cerrar sesión protege rutas → `next=//evil.com` no redirige fuera.

**Decisiones técnicas**
- `cacheComponents` desactivado: toda la app es dinámica por usuario; simplifica la sesión.
- Componentes UI con convenciones shadcn escritos a mano (el registro de shadcn está bloqueado en el entorno de nube).
- Fuentes Geist desde el paquete npm `geist` (sin dependencia de Google Fonts en build).

## 2026-12-08 · Diseño
- **Decisión (usuario):** MVP vertical; dos usuarios en un hogar; aprobados PRD, reglas de negocio, arquitectura,
  visibilidad por cuenta (compartida/privada), StS por persona, lentes de gasto, fórmula StS, costos y nombre provisional.
- Entrevista financiera enviada (pendiente de respuestas; los datos irán al onboarding, nunca al repo).

## Siguiente: H4 · Metas, luna de miel y Safe to Spend
Metas y apartados, aportaciones de pareja/terceros, partidas de viaje multimoneda, Safe to Spend (usa los pagos de
tarjeta y MSI de H3), calendario de pagos.

## Pendientes del usuario
- Respuestas de la entrevista (MSI y estados de cuenta reales = prueba de aceptación de H3).
