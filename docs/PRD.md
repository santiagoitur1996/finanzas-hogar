# PRD — Plataforma de finanzas personales "Brújula" (nombre provisional)

> Estado: **BORRADOR PARA APROBACIÓN** · Versión 0.1 · 2026-12-08
> Moneda principal: MXN · Idioma: español (México) · Usuarios: 2 (pareja, un "hogar")

## 1. Problema

Las herramientas de registro de gastos responden "¿en qué gasté?", pero no "¿cuánto puedo gastar hoy sin
poner en riesgo la luna de miel?". El usuario tiene ingresos quincenales, varias tarjetas de crédito con
fechas de corte distintas, compras a meses sin intereses (MSI) que comprometen ingresos futuros y una meta
grande con fecha fija (luna de miel, hasta $450,000 MXN, boda el 2027-09-25). Sin una vista consolidada,
el saldo bancario sobrestima el dinero realmente disponible.

## 2. Objetivo del producto

Ser el centro de control financiero del hogar que, en menos de 30 segundos, responda:

1. **¿Cuánto dinero tengo?** — liquidez real, separada de lo apartado y comprometido.
2. **¿Cuánto debo?** — tarjetas (incluido el saldo MSI por vencer) y otras deudas.
3. **¿Cuánto puedo gastar?** — Safe to Spend hoy / esta semana / hasta la próxima quincena.
4. **¿Cuánto estoy ahorrando?** — tasa de ahorro del mes y aportaciones a metas.
5. **¿Voy a llegar a mi meta?** — avance vs. ritmo requerido y riesgo de incumplimiento.

## 3. Métricas de éxito

| Métrica | Meta |
|---|---|
| Tiempo para registrar un gasto en móvil | < 10 s (3 toques + monto) |
| Tiempo para responder las 5 preguntas | < 30 s, sin hacer scroll en móvil para las 3 primeras |
| Diferencia saldo app vs. saldo banco tras conciliación | $0.00 |
| Meta luna de miel financiada al 100 % antes de la última fecha de pago a proveedores | Sí |
| Errores de cálculo en el motor financiero | 0 (cubierto por pruebas automatizadas) |

## 4. Usuarios y modelo de hogar

- **Hogar** = unidad que agrupa a los dos miembros. Las metas (luna de miel, boda) son del hogar.
- Cada cuenta, tarjeta y movimiento tiene un **dueño** (miembro) y una **visibilidad**:
  - `compartida`: ambos la ven (ej. cuenta conjunta, tarjeta adicional).
  - `privada`: solo la ve su dueño. Al otro miembro solo le llegan las **aportaciones a metas compartidas**.
- Vistas con selector **"Yo" / "Hogar"**. Safe to Spend se calcula por persona (cada quien gasta su dinero);
  el dashboard del hogar muestra patrimonio y metas consolidadas con lo que cada quien comparte.

## 5. Alcance del MVP vertical (aprobado por el usuario)

### Incluido
| # | Módulo | Alcance MVP |
|---|---|---|
| M0 | Autenticación y hogar | Registro/login (correo + contraseña o enlace mágico), crear hogar, invitar pareja, RLS |
| M1 | Onboarding | Asistente que captura cuentas, tarjetas, MSI, ingresos, fijos, meta luna de miel, colchón |
| M2 | Cuentas y patrimonio | Cuentas (débito, ahorro, efectivo, inversión, crédito, préstamo, activo), saldos, transferencias, patrimonio neto e historial |
| M3 | Ingresos y gastos | Movimientos, categorías/subcategorías personalizables, naturaleza (esencial/discrecional/extraordinario), recurrentes, captura rápida móvil |
| M4 | Tarjetas de crédito | Línea, saldo, disponible, corte, límite de pago, pago mínimo, pago para no generar intereses, anualidad, tasa, utilización |
| M5 | **MSI** | Registro, calendario de mensualidades, % de ingreso comprometido, curva de liberación, simulador de nueva compra |
| M6 | Objetivos | Metas con prioridad, fecha, apartados por cuenta, aportaciones de cada miembro y de terceros, cálculos de avance y riesgo |
| M7 | Luna de miel (básico) | Partidas por destino/categoría, moneda y tipo de cambio, estado (estimado/cotizado/reservado/pagado), anticipos y fechas de pago |
| M8 | Safe to Spend | Hoy / semana / hasta próximo ingreso, con déficit y acciones correctivas |
| M9 | Calendario financiero | Cobros, pagos de tarjeta, MSI, recurrentes, pagos a proveedores, semanas de alta concentración |
| M10 | Dashboard | 5 preguntas, desglose de dinero, alertas, salud financiera con metodología visible, tendencia mensual |
| M11 | Importación | CSV/Excel con mapeo de columnas, pantalla de revisión, deduplicación y conciliación |
| M12 | Exportación | Exportar todos los datos del hogar a CSV/JSON |

### Fuera del MVP (siguientes fases)
- Importación PDF (vía extracción con Claude + revisión).
- Proyección 3/6/12/24 meses con escenarios conservador/base/optimista y simulador "¿Me lo puedo permitir?" completo
  (el MVP incluye el simulador de MSI y Safe to Spend, que cubren el 80 % del uso).
- Comparador de itinerarios y simulador cambiario de la luna de miel.
- CFO con IA, resúmenes diario/semanal/mensual, Telegram/correo.
- Detección de duplicados avanzada y análisis de patrones.
- Conexión bancaria directa (pendiente de evaluar viabilidad en México).

## 6. Requisitos funcionales clave (MVP)

### RF-1 Desglose del dinero (dashboard)
El saldo total líquido se descompone siempre en:
`Saldo bancario líquido = Comprometido (próx. obligaciones) + Fondo de emergencia + Apartado a metas + Libre disposición`.
Si "Libre disposición" es negativo, se muestra en rojo como déficit con su causa principal.

### RF-2 Sin doble conteo
- Una compra con tarjeta es **un gasto** (en la fecha de compra) y aumenta la deuda de la tarjeta.
- El pago de la tarjeta es una **transferencia** (cuenta → tarjeta), nunca un gasto.
- Una transferencia entre cuentas propias no es ingreso ni gasto.
- Un anticipo pagado desde el apartado de la luna de miel no reduce el avance de la meta.

### RF-3 MSI
Ver reglas detalladas en `BUSINESS_RULES.md §4`. Debe mostrar: comprometido mensual por MSI en los próximos 12 meses,
fecha de liberación de cada plan y "capacidad liberada" acumulada mes a mes.

### RF-4 Captura rápida
Botón flotante "+" en móvil → teclado numérico → categoría sugerida (por comercio/últimas usadas) → cuenta
predeterminada → guardar. Instalable como PWA en el teléfono.

### RF-5 Importación
Subir CSV/XLSX → elegir cuenta → mapear columnas (se recuerda el mapeo por banco) → vista previa con
categorías sugeridas, posibles duplicados marcados y transferencias detectadas → confirmar.

## 7. Requisitos no funcionales

- **Seguridad**: Supabase Auth, RLS en todas las tablas, nunca guardar números completos de tarjeta (solo últimos 4),
  CVV, NIP ni credenciales bancarias. Secretos solo en variables de entorno del servidor.
- **Precisión**: montos `numeric(14,2)` en BD y centavos enteros en TypeScript; tipos de cambio `numeric(18,8)`.
- **Pruebas**: motor financiero (dinero, MSI, tarjetas, metas, Safe to Spend, transferencias, conciliación) con pruebas unitarias.
- **Mobile-first**, modo claro/oscuro, WCAG AA, estados vacíos que enseñan qué hacer.
- **Respaldo y portabilidad**: exportación completa; backups diarios de Supabase.
- **Costo**: ≤ $25 USD/mes durante el MVP.

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| Abandono por fricción de captura manual | Captura rápida, importación CSV, recurrentes automáticos |
| Saldos desfasados vs. banco | Conciliación periódica con "ajuste de saldo" explícito y visible |
| Formatos CSV distintos por banco | Mapeo configurable y guardado por institución |
| Privacidad entre la pareja | Visibilidad por cuenta; metas compartidas explícitas |
| La fecha límite real de la luna de miel es antes de la boda | Cada partida tiene fecha de pago; la meta se mide contra el calendario de pagos |
| Variación del tipo de cambio (USD/ZAR/EUR) | Tipo de cambio por partida + contingencia configurable (simulador en fase posterior) |
