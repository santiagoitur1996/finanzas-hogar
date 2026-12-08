# Experiencia de usuario y diseño

## 1. Principios
1. **Respuesta antes que dato**: cada pantalla abre con la conclusión ("Puedes gastar $1,240 hoy") y después el detalle.
2. **Un número, un significado**: nunca "saldo" sin calificativo; siempre "libre", "apartado", "comprometido".
3. **Mobile-first**: diseño a 390 px; en escritorio, barra lateral + contenido a dos columnas.
4. **Calma**: neutros, un acento (verde esmeralda para "en ritmo"), ámbar/rojo solo para alertas reales.
5. **Datos tabulares** con cifras alineadas (`tabular-nums`), formato `$12,345.67`, abreviado `$12.3k` solo en gráficas.

## 2. Navegación

Móvil: barra inferior con 4 destinos + botón central de captura.
```
[ Inicio ]  [ Movimientos ]  ( + )  [ Metas ]  [ Más ]
                                              └─ Cuentas · Tarjetas · MSI · Calendario · Importar · Ajustes
```
Escritorio: barra lateral con todos los módulos y selector **Yo / Hogar** arriba.

## 3. Pantalla de inicio (orden en móvil)

1. **Safe to Spend** (tarjeta héroe): "Puedes gastar **$X hoy**" · semana · hasta la quincena; barra de días.
2. **Luna de miel**: anillo de avance, "Vas $Y adelante/atrás del plan", requerido mensual, riesgo.
3. **Mi dinero** (barra apilada): libre | comprometido | apartado metas | fondo emergencia.
4. **Debo**: total tarjetas + próximos pagos (fecha y monto) + MSI mensual.
5. **Ahorro del mes**: tasa de ahorro y comparación con el mes anterior.
6. **Alertas** (máx. 3, priorizadas).
7. Salud financiera (puntaje + "¿cómo se calcula?"), patrimonio neto con mini-gráfica 12 meses.

## 4. Flujos clave

- **Captura rápida (< 10 s)**: `+` → monto (teclado numérico) → categoría (chips: 6 más usadas) → guardar.
  Cuenta y fecha predeterminadas; "más opciones" para comercio, nota y MSI.
- **Registrar compra a MSI**: en captura, toggle "Meses sin intereses" → plazo (3/6/9/12/18/24) → se crea el gasto y el plan.
- **Pagar tarjeta**: desde la tarjeta → "Registrar pago" → cuenta origen → monto sugerido (PNGI) → transferencia.
- **Apartar para meta**: Meta → "Apartar" → cuenta → monto. "Pagar proveedor" desde una partida de luna de miel.
- **Onboarding** (≈10 min): hogar → cuentas y saldos → tarjetas → MSI vigentes → ingresos → fijos →
  meta luna de miel (tope, mi aportación, la de mi pareja, ya ahorrado) → colchón → dashboard.
  Cada paso se puede saltar y retomar; estados vacíos llevan al paso pendiente.
- **Importar**: subir → mapear → revisar (duplicados, transferencias, categorías) → confirmar.

## 5. Sistema visual
- Tipografía: Inter (UI) con cifras tabulares; Geist Mono opcional para montos grandes.
- Radios de 12–16 px, sombras sutiles, bordes `border/60`, superficies `card` sobre fondo `muted`.
- Modo oscuro de primera clase (no invertido): fondo zinc-950, tarjetas zinc-900.
- Gráficas: áreas suaves con degradado para tendencias, barras apiladas para composición, sin rejillas pesadas.
- Accesibilidad: contraste AA, el color nunca es la única señal (iconos + texto), objetivos táctiles ≥ 44 px.
