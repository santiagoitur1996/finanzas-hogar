# Registro de avances y decisiones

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

## Siguiente: H3 · Tarjetas y MSI
Datos de tarjeta (línea, corte, límite de pago, anualidad, tasa), estados de cuenta, pago para no generar intereses,
utilización, planes MSI con calendario, comprometido mensual, curva de liberación y simulador.

## Pendientes del usuario
- Respuestas de la entrevista (MSI y estados de cuenta reales = prueba de aceptación de H3).
