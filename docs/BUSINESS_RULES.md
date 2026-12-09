# Reglas de negocio y metodología de cálculo

> Fuente de verdad del motor financiero (`src/lib/finance`). La IA (fase 5) **explica** estos resultados; nunca los calcula.
> Toda regla aquí listada debe tener al menos una prueba automatizada.

## 1. Dinero y precisión

- En BD: `numeric(14,2)` para montos, `numeric(18,8)` para tipos de cambio.
- En TypeScript: enteros en **centavos** (`Money = { cents: number, currency: Currency }`). Nunca `float` para montos.
- Conversión de divisas: `mxn_cents = round_half_even(foreign_cents × rate)`. Se guarda el tipo de cambio usado
  en cada operación; nunca se recalcula una operación pasada con un tipo de cambio nuevo.
- Repartos (p. ej. MSI de $10,000 a 3 meses): las diferencias de centavos se cargan a la **primera** mensualidad
  (3,333.34 + 3,333.33 + 3,333.33), igual que lo hacen los bancos.

## 2. Modelo contable (evita la doble contabilización)

Cada cuenta es un **activo** (débito, ahorro, efectivo, inversión, activo) o un **pasivo** (tarjeta de crédito, préstamo).

| Evento | Registro | ¿Afecta gasto/ingreso? |
|---|---|---|
| Nómina | `income` en cuenta débito | Ingreso |
| Compra con débito | `expense` en cuenta débito | Gasto |
| Compra con tarjeta | `expense` en cuenta tarjeta (aumenta deuda) | Gasto **una vez**, en la fecha de compra |
| Pago de tarjeta | `transfer` débito → tarjeta (2 patas ligadas) | No |
| Traspaso entre cuentas propias | `transfer` | No |
| Compra a MSI | `expense` por el monto total + `installment_plan` | Gasto adquirido una vez; los pagos son transferencias |
| Intereses/comisiones de tarjeta | `expense` categoría "Costos financieros" | Gasto |
| Diferencia con el banco | `adjustment` (visible, con nota) | No (se reporta aparte) |
| Reembolso/devolución | `income` con `is_refund=true` → netea la categoría original | Reduce gasto |

**Convención de signo (implementada):** `amount` es el flujo de dinero que *entra* a la cuenta. Gasto negativo,
ingreso positivo, en cualquier tipo de cuenta.
- Activo: `saldo = saldo_inicial + Σ amount`.
- Pasivo: `deuda = deuda_inicial − Σ amount` (una compra con tarjeta de −$500 sube la deuda $500; el pago, +$500, la baja).
- Un reembolso es un `expense` con monto positivo: resta del gasto de su categoría.

**Saldo inicial:** cada cuenta tiene un saldo (o deuda) inicial a una fecha. Los movimientos anteriores a esa fecha
ya están incluidos en él: no se aceptan en captura y no se ofrecen al registrar recurrentes.

### Dos lentes de gasto
- **Gasto adquirido (devengado)**: compras en la fecha en que se hicieron. Se usa para analizar consumo por categoría.
- **Salida de efectivo (flujo)**: dinero que sale de cuentas de activo (incluye pagos de tarjeta y mensualidades MSI).
  Se usa para Safe to Spend, calendario y proyecciones.
- Los presupuestos mensuales por categoría usan **gasto adquirido**, excepto las compras a MSI, que consumen
  presupuesto por su **mensualidad** (para no reventar el presupuesto del mes de compra). Se muestra la nota.

### Recurrentes
Las reglas (nómina, renta, suscripciones) generan ocurrencias para calendario, Safe to Spend y proyecciones, pero
**no se registran solas**: el usuario confirma cada ocurrencia ya ocurrida (fecha ≤ hoy). Registrar una nómina futura
inflaría la liquidez de hoy. Equivalente mensual: semanal ×52/12, cada 14 días ×26/12, quincenal ×2, anual /12.

### Categorización automática
Se sugiere la categoría más usada con el mismo comercio normalizado (sin acentos, sin "SA de CV", sin lo que sigue
a `*`, sin números largos). Coincidencia exacta primero; si no hay, por prefijo. El usuario siempre puede cambiarla.

## 3. Tarjetas de crédito

Implementado en `src/lib/finance/cards.ts` (H3).

- Ciclo: el corte del día `D` cierra el periodo `(corte anterior, corte actual]`; una compra hecha el día de corte
  entra en ese corte. `D` = 31 se acota al fin de cada mes sin "encogerse" en los meses siguientes.
  Límite de pago = fecha capturada en el estado de cuenta o, si no existe, corte + `dias_para_pagar` (por defecto 20).
- **Pago para no generar intereses (PNGI)** del último corte:
  - Si hay estado de cuenta capturado para ese corte: **prevalece el dato del banco**.
  - Si no (estimación): `deuda al corte − mensualidades MSI aún no facturadas a ese corte`. Equivale a cargos
    no-MSI + saldo revolvente previo + mensualidades MSI del ciclo − pagos. Si el saldo inicial de la tarjeta es
    posterior al corte, se usa la deuda a esa fecha y se marca como baja confianza (puede incluir compras del
    ciclo nuevo): se sugiere capturar el estado de cuenta.
  - **Corte anterior al registro:** si no hay estado de cuenta capturado y el límite de pago de ese corte venció antes
    del saldo inicial de la tarjeta, se da por pagado (PNGI = 0, etiqueta "Antes de tu registro") y el saldo inicial
    cuenta para el ciclo abierto. Si quedó pendiente, el usuario captura ese estado de cuenta y prevalece.
    Si el límite aún no vence a la fecha del saldo inicial, se mantiene la estimación de baja confianza.
  - `pagado desde el corte` = abonos a la tarjeta con fecha > corte y ≤ hoy. `restante = máx(0, PNGI − pagado)`.
- **Pago mínimo estimado** (si el estado de cuenta no lo trae): máx(1.5 % del saldo revolvente, 1.25 % de la línea)
  + MSI facturado en el ciclo, acotado al PNGI. Se muestra descontando lo ya pagado. Pagar solo el mínimo genera intereses.
- **Ciclo abierto** (a pagar tras el próximo corte) = deuda actual − restante del corte cerrado − MSI no facturado al próximo corte.
  Si el usuario capturó por adelantado el estado de cuenta del próximo corte (p. ej. lo ve en la app del banco),
  prevalece: ciclo abierto = su PNGI − lo pagado de más sobre el corte cerrado; su límite de pago también prevalece.
- El formulario de estado de cuenta propone el corte cerrado si aún es estimado; si ya está capturado o es anterior
  al registro, propone el próximo corte.
- Deuda total = saldo de la cuenta tarjeta (incluye el saldo MSI pendiente, como lo reporta el banco) =
  restante del corte cerrado + ciclo abierto + MSI por facturar.
- Crédito disponible = línea − deuda total.
- Utilización = deuda total / línea. Semáforo: < 30 % sana, 30–50 % ámbar, ≥ 50 % alerta (≥ 70 % crítica).
- Alertas (con ícono y etiqueta, nunca solo color): pago vencido; límite de pago en ≤ 5 días; utilización ≥ 50 %;
  anualidad en ≤ 30 días. Pendientes para H4/H5: PNGI > liquidez libre, MSI que termina.
- **Pagar la tarjeta es una transferencia** (cuenta → tarjeta), nunca un gasto. El botón "Registrar pago" abre la
  captura de transferencia prellenada con el restante.
- Solo se guardan los últimos 4 dígitos (opcional). Nunca número completo, CVV ni NIP.

## 4. Meses sin intereses (MSI)

Implementado en `src/lib/finance/msi.ts` (H3). Plan: `monto_original`, `fecha_compra`, `plazo` (n), `tarjeta`,
`primer_corte` (primer estado de cuenta que incluye mensualidad; por defecto el primer corte ≥ fecha de compra).

- **Compra nueva a MSI**: se registra el gasto por el total en la fecha de compra (cuenta una sola vez en el
  presupuesto y sube la deuda) y el plan describe cuándo se cobra cada mensualidad. Gasto y plan se crean juntos
  (`create_msi_purchase`); el monto, tarjeta o tipo del gasto ya no se editan (se borra y se registra de nuevo;
  borrar el gasto borra el plan).
- **MSI previo** (anterior al saldo inicial de la tarjeta): no se registra gasto, porque ya está en la deuda inicial.
  El usuario indica cuántas mensualidades lleva pagadas y se deduce `primer_corte`: la siguiente por pagar es la del
  corte más antiguo cuya fecha límite es posterior a hoy.
- `mensualidad_k` según §1 (centavos residuales a la primera).
- Mensualidad k cae en el ciclo `primer_corte + (k−1)` y se paga en el límite de pago de ese ciclo.
- `pagadas` = mensualidades con fecha límite ≤ hoy.
- `pendientes = n − pagadas`; `saldo_pendiente = Σ mensualidades pendientes`.
- `fecha_liquidación` = fecha límite de pago de la última mensualidad.
- **Comprometido MSI del mes m** = Σ mensualidades de todos los planes cuyo límite de pago cae en m.
- **% de ingreso comprometido** = (comprometido MSI del mes + equivalente mensual de recurrentes de gasto) /
  equivalente mensual de ingresos recurrentes **confirmados**. Sin ingreso confirmado no se calcula.
- **Capacidad liberada en m** = comprometido MSI(mes actual) − comprometido MSI(m).
- Liquidación anticipada: las mensualidades no facturadas a la fecha de liquidación se cobran juntas en el siguiente
  corte (y su límite de pago). Se puede deshacer.
- **Simulador** (no persiste nada): mensualidad y calendario con el ciclo de la tarjeta elegida; compara MSI contra
  contado: `rendimiento = Σ_k saldo_aún_no_pagado_k × tasa/12` (interés simple mensual, la tasa por defecto es la
  mayor registrada en tus cuentas; no se inventa) vs `descuento de contado`; conviene MSI si rendimiento > descuento,
  solo si pagas cada mensualidad a tiempo. No considera impuestos ni inflación. Muestra el mes más cargado y el
  % de ingreso comprometido resultante. El efecto en Safe to Spend y metas llega con H4.

## 5. Desglose de liquidez (dashboard)

Sobre cuentas de activo marcadas `es_liquida` (débito, ahorro disponible, efectivo; inversiones a plazo no):

```
Liquidez total        = Σ saldos de cuentas líquidas visibles en el alcance (Yo/Hogar)
Fondo de emergencia   = Σ apartados a la meta tipo "emergencia"
Apartado a metas      = Σ apartados a otras metas
Comprometido          = obligaciones entre hoy y el siguiente ingreso confirmado (ver §6)
Libre disposición     = Liquidez total − Fondo − Apartados − Comprometido
```

Patrimonio neto = Σ activos (todas las cuentas de activo, a valor capturado) − Σ pasivos.
El historial se deriva de saldos iniciales + movimientos (no se guardan fotos).
Los apartados reducen la liquidez solo en las cuentas líquidas del alcance; la pareja ve los apartados de metas
compartidas aunque la cuenta sea privada.

## 6. Safe to Spend (StS)

Responde "¿cuánto puedo gastar en discrecionales sin dejar de cubrir obligaciones, fondo y metas?".

1. Se construye el **flujo proyectado día a día** desde hoy hasta el horizonte `H` (por defecto 45 días):
   - Saldo inicial = liquidez total − fondo de emergencia − apartados a metas.
   - (+) Ingresos **confirmados** en su fecha (los "esperados" no cuentan; sí aparecen en escenarios).
   - (−) Pagos de tarjeta en su fecha límite (PNGI conocido o estimado, incluye compras ya hechas en el ciclo abierto y MSI).
   - (−) Gastos fijos y recurrentes, pagos programados y extraordinarios.
   - (−) Aportaciones planeadas a metas (p. ej. "apartar $X cada quincena para la luna de miel").
   - Pagos a proveedores de la luna de miel: **informativos** (ya están cubiertos por el apartado restado al inicio).
   - Mismo día: primero salidas, luego entradas (conservador).
2. `Colchón` configurable (por defecto $3,000).
3. **StS total = min(saldo proyectado en cualquier día del horizonte) − colchón.**
   Así una compra de hoy nunca deja sin fondos un pago que llega en tres semanas.
4. Desgloses:
   - `StS hasta próximo ingreso` = StS total.
   - `StS diario` = StS total / días hasta el próximo ingreso confirmado (mínimo 1).
   - `StS semanal` = min(StS total, StS diario × 7). (No se resta el gasto de la semana: ya redujo el saldo.)
5. Una compra discrecional con tarjeta reduce el StS inmediatamente (agrega a la obligación del ciclo).
6. Si StS < 0: se muestra el **déficit**, el día en que ocurre el mínimo y acciones sugeridas, ordenadas por impacto:
   reducir aportación a una meta de menor prioridad, posponer un pago programado, mover dinero de un apartado, etc.
   (El sistema **sugiere**; nunca mueve dinero.)

## 7. Objetivos

Para cada meta (`monto_objetivo`, `fecha_límite`, `fecha_inicio`, prioridad):

```
progreso        = apartado actual + pagos ya realizados con cargo a la meta + aportaciones de terceros recibidas
pendiente       = max(0, monto_objetivo − progreso)
% avance        = progreso / monto_objetivo
días_restantes  = fecha_límite − hoy
requerido/día   = pendiente / días_restantes        (semanal ×7, mensual ×30.44)
esperado_hoy    = monto_objetivo × (hoy − inicio) / (límite − inicio)     (curva lineal)
desviación      = progreso − esperado_hoy
ritmo_real      = aportaciones netas de los últimos 90 días / 90 × 30.44 (mensual)
fecha_estimada  = hoy + pendiente / ritmo_real     (si ritmo_real ≤ 0 → "sin fecha")
```

- **Sin duplicar**: pagar un anticipo desde el apartado mueve el monto de "apartado" a "pagado"; el progreso no cambia.
  Una aportación de la pareja es un apartado con `member_id` de la pareja.
- Terceros: "recibida" suma al avance (pagada directo a proveedor o no depositada); "prometida" no suma, pero reduce
  lo que falta ahorrar por cuenta propia. Si el dinero se deposita en tus cuentas: ingreso + apartado.
- Liberar: nunca más de lo apartado por meta y cuenta. Los apartados no se hacen en tarjetas ni préstamos.
- **Fecha límite efectiva de la luna de miel** = la más temprana entre la fecha de la meta y la fecha de pago
  de cada partida pendiente (cada partida debe estar cubierta antes de su fecha).
- **Riesgo de incumplimiento** (bajo/medio/alto):
  `cobertura = capacidad mensual / requerido mensual`, donde capacidad = aportación periódica planeada (mensualizada)
  o, si no hay plan, el ritmo real de 90 días.
  ≥ 1.1 bajo · 0.9–1.1 medio · < 0.9 alto. Se muestra la cobertura numérica, no solo la etiqueta.
- Escenarios (MVP): "ritmo actual", "ritmo requerido" y "+$X/mes" como líneas en la gráfica de la meta.

## 8. Luna de miel

- Partida: destino, categoría (vuelo, hotel, safari, actividad, transporte, comida, seguro, visa, otros),
  proveedor, moneda, monto, tipo de cambio usado, estado `estimado | cotizado | reservado | pagado`,
  fecha de pago del saldo, política de cancelación.
- `costo_total_mxn` = Σ partidas convertidas (pagos reales con su TC histórico; pendientes con el TC de referencia vigente)
  + contingencia (% configurable, por defecto 8 % sobre lo no pagado en moneda extranjera).
- El presupuesto (tope $450,000) y el costo proyectado se muestran juntos; si costo > tope, alerta.
- Pendiente de una partida en moneda extranjera = (monto − pagado en esa moneda) × TC de referencia más reciente
  (o el TC de la partida si no hay). Pagado = cargo real en MXN.
- Puntos de control: por cada fecha de pago, lo acumulado pendiente debe estar cubierto por el apartado; la fecha
  límite efectiva es la primera fecha no cubierta.

## 9. Indicador de salud financiera (0–100, metodología visible)

| Componente | Peso | 100 % de puntos cuando | 0 puntos cuando |
|---|---|---|---|
| Tasa de ahorro (aportaciones a metas + ahorro / ingreso neto, prom. 3 meses) | 25 | ≥ 20 % | ≤ 0 % |
| Fondo de emergencia (meses de gasto esencial cubiertos) | 20 | ≥ 3 meses | 0 |
| Utilización de tarjetas | 15 | ≤ 10 % | ≥ 70 % |
| Ingreso comprometido (fijos + MSI / ingreso) | 20 | ≤ 40 % | ≥ 80 % |
| Metas en ritmo (meta principal: cobertura §7) | 20 | ≥ 1.1 | ≤ 0.5 |

Interpolación lineal entre extremos. La pantalla muestra cada componente, su valor y cuántos puntos aporta.

- Componente sin datos (p. ej. sin tarjetas configuradas): se muestra "Sin datos" y el puntaje se reescala sobre los
  pesos medibles. Con menos de **50 de 100** puntos medibles no se publica puntaje ("Datos insuficientes").
- Tasa de ahorro: (ingresos − gastos) / ingresos de los 3 meses completos anteriores; si en ellos no hay ingresos,
  el mes en curso (se indica en pantalla). Lo apartado a metas no es gasto, así que ya cuenta como ahorro.
- Gasto esencial mensual = el mayor entre el promedio de gasto esencial de esa ventana y los gastos fijos (conservador).
- Ingreso comprometido = (gastos fijos mensualizados + MSI del mes) / ingresos fijos confirmados.
- Niveles: 80–100 sólida · 60–79 estable · 40–59 frágil · 0–39 en riesgo.

### Alertas (urgente > atención > aviso)
Déficit de StS (urgente) · tarjetas (pago vencido, ≤ 5 días, utilización ≥ 50 %, anualidad) · luna de miel: primer
pago no cubierto por el apartado a ≤ 30 días (urgente) o ≤ 60 días (atención), costo proyectado arriba del tope ·
metas con riesgo alto (atención) o medio (aviso) · ingreso comprometido ≥ 60 % (≥ 80 % urgente) · sin ingreso confirmado.

## 10. Importación y conciliación

- Hash de deduplicación: `sha256(cuenta | fecha | monto | descripción normalizada)`; coincidencias exactas se marcan
  como duplicado; coincidencias ±$0.01 y ±3 días se marcan como "posible duplicado" para revisión.
- Detección de transferencias: un cargo en cuenta A y un abono del mismo monto en cuenta B propia en ±2 días
  → se proponen como transferencia (incluidos pagos de tarjeta).
- Conciliación: el usuario captura el saldo del banco a una fecha; la diferencia se registra como `adjustment`.
- Formatos: montos "$1,234.56", "1.234,56", "(1,234.56)", "1,234.56-"; fechas d/m/a (por defecto en México), m/d/a,
  a-m-d, "8-dic-26", número de serie de Excel. Cargos y abonos en columnas separadas o una columna con signo
  (opción "los cargos vienen en positivo" para tarjetas). Archivos UTF-8 o Windows-1252.
- Cada movimiento existente empareja con una sola fila (dos cafés iguales el mismo día no se confunden).
  Duplicados exactos y posibles vienen sin marcar; los ajustes de conciliación no cuentan como coincidencia.
- Traspaso detectado: el movimiento de la otra cuenta (ingreso o gasto, no MSI ni pago de la luna de miel) se convierte
  en la otra pata; deshacer la importación lo regresa a su tipo y categoría originales.
- Filas anteriores al saldo inicial de la cuenta no se importan: ya están incluidas en él.
- Categoría sugerida por historial (§2, categorización automática), solo del tipo correcto (ingreso/gasto).

## 11. Plan de quincena (H7)

Cada miembro tiene su plan (`pay_plans`): días de pago (por omisión 15 y 31; el 31 se acota al último día del mes),
tope de salidas por quincena y las categorías que cuentan como "salidas" (una principal incluye sus subcategorías).

- **Periodo:** del último día de pago ≤ hoy a la víspera del siguiente. El día de pago abre un periodo nuevo.
- **Reparto del ingreso del periodo, en orden:** gastos fijos → pagos de tarjeta y MSI → ahorro fijo → salidas (tope)
  → margen. Todo lo que vence dentro del periodo se paga con ese ingreso.
  - *Ingreso:* ocurrencias de reglas de ingreso **confirmadas** en cuentas líquidas propias + ingresos esperados ya
    recibidos (con su monto y fecha reales) + otros ingresos registrados en el periodo en esas cuentas (p. ej. la
    primera quincena, antes de que empiece la regla). Sin doble conteo: se omiten los ligados a una regla o a un
    esperado y los que coinciden en cuenta, fecha y monto con una ocurrencia de regla. Los esperados pendientes no
    cuentan (§12).
  - *Fijos:* reglas de gasto de cuentas propias de efectivo. Los cargos fijos a tarjeta no se cuentan aquí: llegan en
    el pago de la tarjeta (sin doble conteo).
  - *Tarjetas:* pago para no generar intereses de las tarjetas propias que vence en el periodo (estado de cuenta o
    estimación, incluye MSI); si un pago está vencido, su saldo pendiente. Las **salidas cargadas a la tarjeta desde
    que existe el plan** se descuentan de ese pago: ya salieron del tope en su quincena (sin doble conteo).
  - *Ahorro fijo:* ocurrencias en el periodo de los planes de aportación del miembro (`goal_contribution_plans`).
- `disponible = ingreso − fijos − tarjetas − ahorro`; `margen = disponible − tope` (negativo: el ingreso de la
  quincena no alcanza para el tope).
- **Saldo libre al inicio** (`periodCarryover`): cuentas líquidas propias a la víspera del periodo (una cuenta dada de
  alta dentro del periodo aporta su saldo inicial) − apartados en ellas. No es ingreso: solo cubre faltantes.
  `con saldo = disponible + saldo libre`; `presupuesto de salidas = max(0, min(tope, con saldo))`;
  `saldo que quedaría = con saldo − tope`. Las ocurrencias de reglas anteriores al alta de la cuenta no se cuentan
  (ya están en el saldo inicial).
- **Salidas gastadas:** gastos del miembro (cualquier cuenta) en el periodo con categoría seleccionada; los reembolsos
  restan; nunca negativo.
- **Estado:** sin ingreso · excedido (gastado > presupuesto) · atención (≥ 80 % usado, o 15 % arriba del ritmo parejo
  `presupuesto × días transcurridos / días del periodo`) · en plan.
- Lo que queda por día = restante / días que faltan (contando hoy).

## 12. Ingresos esperados (comisiones y bonos)

- Se capturan con monto y fecha estimados (opción de repetir N meses). **No cuentan** para saldos, Safe to Spend ni el
  plan de quincena hasta confirmarse.
- "Ya entró" (`confirm_expected_income`) crea el ingreso real con el monto, fecha y cuenta reales, y lo liga; la
  diferencia con lo estimado se muestra. "Deshacer" borra ese ingreso y regresa a esperado. "No llegó" lo cancela.
- Estado derivado: cancelado › recibido (tiene movimiento ligado) › esperado. Esperado con fecha pasada = "¿Ya entró?".
- **Por llegar** (Mi quincena): esperados pendientes de esta quincena (incluye vencidos) y de la siguiente, separados
  en libres y para metas. "Si entra todo, te quedarían libres" = lo libre de hoy (margen, o saldo que quedaría si se
  usa saldo) + los libres de esta quincena.
- Cada quien captura y administra los suyos; la pareja los ve si puede ver la cuenta de depósito.
- **Destino opcional (meta):** p. ej. comisiones para la luna de miel. Al confirmar, además del ingreso se crea un
  apartado por el monto real en la cuenta de depósito (`allocation_id`); deshacer borra ambos. En la proyección se
  restan de "con comisiones" (quedan apartadas, no libres) y la recomendación de ahorro dice cuánto deben aportar las
  comisiones al mes cuando el ahorro fijo no alcanza (§13).
- **Proyección por mes** (`projection.ts`, pantalla Ingresos esperados): del mes en curso (de hoy a fin de mes) hasta el
  último mes con comisiones esperadas (mínimo 3 meses, máximo 12). Por mes: ingreso seguro (nómina confirmada y
  comisiones ya recibidas) − fijos − tarjetas y MSI (estados de cuenta, ciclo abierto neto de salidas y mensualidades
  MSI posteriores) − ahorro fijo − salidas (mes en curso: lo que queda de la quincena actual + el tope por cada pago
  futuro; meses siguientes: tope × días de pago del mes) = **te quedaría (seguro)**; + comisiones esperadas (las
  vencidas en el mes en curso) = **con comisiones**. Solo informativa: no cambia Safe to Spend ni la quincena.
  Las compras nuevas con tarjeta fuera de las salidas no se proyectan.

## 13. Recomendaciones de la quincena

Reglas deterministas del motor (`advice.ts`), con montos concretos; sugieren, nunca mueven dinero:
- Sin plan → armarlo. Sin ingreso confirmado → registrar la nómina como regla quincenal.
- Disponible < 0 pero el saldo libre lo cubre → aviso: cuánto se usa del saldo y cuánto quedaría (o bajar salidas).
- Ni con el saldo libre alcanza → urgente: cuánto falta y si pausar el ahorro de la quincena lo cubre.
- Margen < 0: si el saldo libre completa el tope → aviso informativo; si no → bajar salidas a lo que hay o apartar
  menos ahorro.
- Salidas: excedido (cuánto), atención (restante y diario) o en plan (restante y diario).
- Margen > 0 → a la meta principal si va en riesgo medio/alto; si no, al colchón o a adelantar un MSI.
- Ahorro para la meta principal (entre los dos) vs `ceil(requerido mensual / 2)` por quincena: sin plan o insuficiente
  → cuánto hace falta.
- Ingresos esperados vencidos → "¿Ya entró…?".
