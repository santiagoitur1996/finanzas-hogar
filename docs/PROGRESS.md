# Registro de avances y decisiones

## 2026-12-08 · H7 Plan de quincena, ingresos esperados y recomendaciones ✅
**Entregado**
- Migración `20261208000009`: `pay_plans` (uno por miembro: días de pago, tope de salidas, categorías de salidas) y
  `expected_incomes` (comisiones/bonos con estado derivado). Funciones `confirm_expected_income` (crea el ingreso real
  y lo liga, atómico) y `undo_expected_income`. RLS: la pareja ve, cada quien escribe lo suyo. Permisos explícitos
  (tablas y EXECUTE) para el proyecto en la nube; verify.sql los revisa.
- Motor: `paycycle.ts` (periodo 15/31 con fin de mes, reparto, estado y ritmo de salidas, salidas por categoría con
  subcategorías y reembolsos), `expected.ts` (por mes, real vs estimado, vencidos, pendiente en rango) y `advice.ts`
  (recomendaciones con montos: faltante, bajar salidas, sobrante a la meta o colchón, ahorro necesario por quincena,
  "¿Ya entró…?"). BUSINESS_RULES §11–13.
- Pantallas: **Mi quincena** (reparto, barra de salidas con marca de ritmo, "Qué hacer esta quincena", detalle por
  bolsa, ahorro fijo para la meta principal con plan de aportación quincenal, ajustes del plan), **Ingresos esperados**
  (captura con repetición mensual, "Ya entró" con monto/fecha/cuenta reales, deshacer, editar, "No llegó", reactivar)
  y tarjeta **Tu quincena** en Inicio. Menú: Mi quincena e Ingresos esperados.
- Proyección por mes en Ingresos esperados (`projection.ts`): lo seguro vs con comisiones esperadas, mes a mes,
  sin afectar Safe to Spend (pedido tras las primeras pruebas).
- Primera quincena: cuentan también los ingresos registrados a mano en el periodo (sin doble conteo con reglas).
- Migración `20261209000010`: ingresos esperados con meta destino; "Ya entró" aparta el monto real para la meta
  (estrategia del usuario: $20,000/mes de ahorro fijo + comisiones para el viaje).
- El plan considera el saldo libre al inicio de la quincena: un faltante cubierto con saldo ya no es urgente
  (pagos de tarjeta acumulados antes de usar la app).
- Recuadro **Por llegar** en Mi quincena (esta quincena y la siguiente): comisiones, aguinaldo y bonos aún no
  sumados, si son libres o van a una meta, y cuánto quedaría libre si entran; resumen en Inicio.

**Verificación**
- 293 pruebas Vitest (38 nuevas del motor, 4 de RLS, 2 de permisos). E2E h1–h7 y a11y (25 pantallas × 2 modos) en
  verde. Migración probada en local simulando la nube (sin permisos por omisión).

**Decisiones**
- Sin tabla de presupuestos por categoría: el usuario pidió un tope de salidas por quincena; el resto se reparte por
  bolsas. El ahorro fijo reutiliza los planes de aportación (ya reservan en Safe to Spend).
- Salidas pagadas con tarjeta: se descuentan del pago de la tarjeta en el plan (solo las posteriores a la creación del
  plan), para no pedir el mismo dinero dos veces.
- El asesor con Claude (texto en lenguaje natural sobre estas cifras) queda para la siguiente entrega: requiere la
  llave de la API de Anthropic en Vercel (solo servidor) y solo enviará cifras agregadas.

## 2026-12-08 · H6 Producción del MVP ✅ (código) · despliegue pendiente de tus cuentas
**Entregado**
- PWA instalable: `manifest.webmanifest` (inicio en `/inicio`, standalone, es-MX), íconos 192/512/maskable y de Apple
  generados desde `public/icons/icon.svg` con `scripts/make-icons.mjs`, metadatos `appleWebApp`.
- Service worker mínimo (`public/sw.js`): navegaciones siempre a la red y, sin conexión, `offline.html`.
  **No guarda datos financieros** en el dispositivo (solo esa página autocontenida). Solo se registra en producción.
- Encabezados de seguridad en `next.config.ts`: CSP sin terceros (`connect-src 'self'`, `frame-ancestors 'none'`,
  `object-src 'none'`), HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; sin `X-Powered-By`.
- Confirmación de correo para producción: `/auth/confirmar` (acepta `token_hash`+`type` o `code` PKCE; enlace inválido
  → `/login` con aviso, nunca un error), `signUp` envía `emailRedirectTo`.
- Accesibilidad (axe-core, WCAG 2.1 AA, 23 pantallas × claro/oscuro): corregidos foco dentro de gráficas ocultas a
  lectores de pantalla, contraste del verde de ingresos (`emerald-700`, 4.5:1) y orden de encabezados
  (`CardTitle` ahora es `h2`). Resultado: 0 violaciones, incluidas las moderadas.
- Gráfica de patrimonio: eje con 4 marcas redondas y margen (antes repetía "$35 k" con una serie plana).
- Migración `20261208000006`: ninguna función ejecutable sin sesión y disparadores fuera de la API (advertencias del
  Security Advisor), `search_path` fijo en `set_updated_at`; prueba en `tests/function-grants.test.ts`.
- Migración `20261208000007`: permisos explícitos de tablas para `authenticated`/`service_role`. El proyecto en la nube
  se creó sin exposición automática de tablas y la app recibía 403 (las migraciones dependían de los GRANT por
  omisión del stack local). Lotes de importación solo lectura. Probada en local simulando el estado de la nube.
- `supabase/verify.sql`: verificación de solo lectura (tablas, RLS, políticas, permisos de authenticated, nada para anon,
  funciones, search_path, catálogo, migraciones). Producción: 0 fallas de 168.
- Migración `20261208000008`: EXECUTE explícito para authenticated en auxiliares de RLS y RPC. En la nube solo lo
  tenían vía PUBLIC y la 000006 lo retiró (las políticas fallaban con "permission denied for function
  is_household_member"); se corrigió en producción minutos después. verify.sql ahora lo revisa y la simulación
  local quita también los permisos heredados de funciones.
- Producción (Supabase `Brujula`, us-west-2): migraciones 1–8 aplicadas y registradas con las mismas versiones del repo.
- `docs/DEPLOY.md`: Supabase en la nube (`link`, `db push`, URLs de Auth, plantilla de correo), Vercel y verificación.

- Ajustes tras el primer uso real: botón **Cerrar** en las pantallas de captura (la PWA no tiene "atrás"); tarjetas
  registradas a mitad de ciclo: un corte cuyo límite venció antes del alta se da por pagado (etiqueta "Antes de tu
  registro"), el estado de cuenta del próximo corte capturado por adelantado prevalece sobre la estimación y el
  formulario propone ese corte (BUSINESS_RULES §3).

**Verificación**
- 238 pruebas Vitest; E2E h1–h6 y `e2e/a11y.mjs` en verde. `e2e/h6.mjs` comprueba manifest e íconos, encabezados
  (sin `unsafe-eval` en producción), redirección segura de `/auth/confirmar` (incluye `next=//evil`), cero errores de
  CSP en consola, caché del SW limitada a `/offline.html` y la página sin conexión.

**Decisiones**
- CSP sin nonce (`'unsafe-inline'` en scripts): con nonce toda página sería dinámica y no hay scripts de terceros
  que mitigar; se revisará si se agrega analítica o la integración con Claude en el cliente.
- Sin modo sin conexión con datos: mostrar cifras viejas como si fueran actuales contradice "Safe to Spend" y
  guardar finanzas en el dispositivo amplía la superficie de riesgo.

## 2026-12-08 · H5 Dashboard, salud, alertas, importación y exportación ✅
**Entregado**
- Migración `20261208000005`: `import_batches` (cuenta, archivo, mapeo usado, conversiones para deshacer; solo
  lectura directa), `transactions.import_batch_id` y `dedup_hash` (sha256). Funciones `import_transactions`
  (todo o nada; crea traspasos o convierte el movimiento de la otra cuenta en su contrapartida) y `undo_import_batch`
  (solo quien importó; regresa las conversiones a su estado original). RLS con prueba.
- Motor: `health.ts` (5 componentes, interpolación lineal, reescala sin inventar valores, mínimo 50 puntos medibles),
  `alerts.ts` (déficit, tarjetas, pagos de la luna de miel no cubiertos a ≤ 60 días, costo arriba del tope, metas en
  riesgo, ingreso comprometido ≥ 60 %, sin ingreso), `import.ts` (montos y fechas en formatos mexicanos, detección de
  encabezados y columnas, duplicados exactos/posibles, traspasos ±2 días) y `src/lib/import/table.ts` (CSV con detección
  de separador y Windows-1252, XLSX con `fflate`, CSV de salida protegido contra fórmulas).
- Pantallas: Inicio con las 5 preguntas en el orden de UX (Safe to Spend hoy/semana/hasta la quincena, meta con
  "vas $X adelante/atrás", barra apilada de Mi dinero, Debo con próximos pagos y MSI del mes, Ahorro vs mes anterior),
  salud financiera, alertas (urgentes arriba, 3 más y "Ver todas"), tendencia de 6 meses y patrimonio. Páginas
  Salud financiera (metodología y fuentes), Alertas, Importar (archivo → columnas → revisión → confirmar → conciliar,
  historial con deshacer) y Primeros pasos (9 pasos detectados con datos reales; los opcionales se pueden saltar).
  Exportación JSON (respaldo completo) y CSV de movimientos desde Ajustes.
- Al crear o unirse a un hogar se llega a Primeros pasos.

**Verificación**
- 238 pruebas Vitest (motor + validación + RLS). Formatos de monto/fecha, XLSX real y deduplicación con casos a mano.
- E2E `e2e/h5.mjs`: CSV Windows-1252 con cargos/abonos y fila de total (saldo 31,914.50); reimportar = 3 duplicados;
  XLSX de tarjeta con fecha serial de Excel y signo invertido → pago emparejado como traspaso (ahorro del mes 23,714.50);
  deshacer (21,914.50); salud sin puntaje con 25 de 100 puntos medibles; exportación CSV/JSON. `h1`–`h4` en verde.

**Decisiones**
- El archivo se lee en el navegador; al servidor solo llegan filas normalizadas (nunca el archivo).
- El mapeo se recuerda por cuenta (último lote), no por institución: no hizo falta la tabla `institutions`.
- Filas anteriores al saldo inicial de la cuenta no se importan (ya están incluidas en él), igual que en la captura.
- Fechas ambiguas (todas ≤ 12) se leen día/mes/año; la vista previa las muestra y el usuario puede cambiar el formato.
- Salud financiera: tasa de ahorro sobre los 3 meses completos anteriores (si no hay ingresos en ellos, el mes en curso,
  y se indica); gasto esencial = mayor entre su promedio y los gastos fijos (conservador). Sin puntaje con < 50 de
  100 puntos medibles: un "100 Sólida" con un solo componente sería engañoso.
- Primeros pasos: el paso del colchón se completa al guardar Ajustes (los valores por defecto no cuentan como revisados).

## 2026-12-08 · H4 Metas, luna de miel y Safe to Spend ✅
**Entregado**
- Migración `20261208000004`: `goals` (compartida o personal), `goal_allocations` (apartar/liberar; nunca en pasivos;
  no se libera más de lo apartado por cuenta), `goal_contribution_plans`, `goal_external_contributions`
  (prometida/recibida), `trip_items` multimoneda, `trip_payments`, `fx_rates` por hogar. Funciones `pay_trip_item`
  (gasto + pago + liberación del apartado en una sola transacción) y `release_allocation_for_payment`. RLS en todas.
- Motor: `goals.ts` (avance sin duplicar, requerido, ruta lineal, ritmo real 90 días, cobertura y riesgo, fecha
  estimada), `trip.ts` (costo real + pendiente al TC de referencia + contingencia, puntos de control por fecha de pago,
  fecha límite efectiva) y `sts.ts` (flujo día a día, StS, diario/semanal, desglose de liquidez, acciones ante déficit,
  calendario semanal con semanas pesadas).
- Pantallas: Metas (lista, nueva, detalle con apartados, aportación periódica, terceros y gráfica real vs ruta),
  Luna de miel (costo vs tope, pagos a proveedores cubiertos, partidas por destino, pago con o sin cargo al apartado,
  tipos de cambio de referencia), Calendario (90 días por semana), Inicio con "¿Cuánto puedo gastar?",
  "¿Voy a llegar a mi meta?" y desglose de liquidez. Ajustes: colchón, horizonte de StS y % de contingencia.
- Corrección transversal: **los formularios conservan sus selecciones tras un error de validación**
  (`ActionForm`). React 19 reinicia el `<form action>` al enviarlo y los `<select>` volvían a la primera opción;
  ahora se envía vía `onSubmit` + transición y el formulario solo se reinicia cuando la acción tiene éxito.

**Verificación**
- 157 pruebas Vitest (motor + validación + RLS). Escenarios de StS, costo de viaje y metas verificados a mano.
  RLS: la pareja no ve metas personales ni sus apartados; no se aparta en cuentas ajenas privadas; los apartados
  automáticos de pagos no se borran a mano; no se libera más de lo apartado.
- E2E `e2e/h4.mjs` con cifras exactas (costo 139,900; avance 150,000 sin cambio al pagar el vuelo desde el apartado;
  StS 87,000 · 29,000/día; liquidez 220,000 = 15,000 + 110,000 + 95,000; StS baja a 77,000 al apartar 10,000 al fondo).
  `h1`, `h2` y `h3` siguen en verde con `ActionForm`.

**Decisiones**
- `StS semanal = min(StS, diario × 7)`: se quitó "− gasto discrecional de la semana" porque ese gasto ya redujo el saldo
  (era doble conteo).
- Mismo día: salidas antes que entradas (conservador). Solo ingresos confirmados.
- Los pagos a proveedores de la luna de miel son informativos en StS: ya están cubiertos por el apartado (que se resta
  del saldo inicial). Las aportaciones periódicas planeadas sí son salidas.
- Cobertura de meta = aportación planeada mensual (o, si no hay, el ritmo real de 90 días) / requerido mensual.
- Aportación de tercero "prometida" no cuenta como avance, pero reduce lo que falta ahorrar por cuenta propia;
  "recibida" = pagada directo a un proveedor o no depositada en tus cuentas (si la depositas, regístrala como ingreso + apartado).
- Pagar una partida "desde el apartado" libera ese monto el mismo día: el avance no cambia. Con tarjeta no se permite
  (el apartado vive en cuentas de débito/ahorro).
- Tipos de cambio capturados por el usuario (sin servicios externos); lo pagado usa el cargo real en MXN.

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

## Siguiente: despliegue y uso real (criterio de aceptación de H6)
Seguir `docs/DEPLOY.md` con tus cuentas de Supabase y Vercel, instalar la app en ambos celulares y usarla a diario
una o dos semanas; con esa retroalimentación se cierra H6 y se planea la fase 2 (asesor con Claude, n8n).

## Pendientes del usuario
- Respuestas de la entrevista (MSI y estados de cuenta reales = prueba de aceptación de H3).
- Un CSV/XLSX real de cada banco para confirmar el mapeo (se usa en tu navegador; no va al repositorio).
- Partidas reales de la luna de miel (cotizaciones, monedas y fechas de pago) para validar el costo proyectado.
