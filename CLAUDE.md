# CLAUDE.md

Plataforma de finanzas personales para una pareja (hogar de 2 usuarios). Meta prioritaria: luna de miel
(tope $450,000 MXN, boda 2027-09-25). Comunicación con el usuario: **español**, tono profesional y analítico, MXN.

## Lee antes de trabajar
- `docs/PRD.md` — alcance y requisitos (MVP vertical).
- `docs/BUSINESS_RULES.md` — **fuente de verdad** de cálculos (doble conteo, MSI, StS, metas, salud).
- `docs/ARCHITECTURE.md` — stack, estructura, modelo de datos, RLS.
- `docs/ROADMAP.md` y `docs/PROGRESS.md` — dónde vamos y decisiones tomadas/pendientes.

## Reglas no negociables
- Montos: centavos enteros en TS, `numeric(14,2)` en BD. Nunca `float` para dinero.
- Todo cálculo financiero vive en `src/lib/finance` (puro, sin BD) y tiene pruebas Vitest.
- Pago de tarjeta y traspasos = transferencias, nunca gastos. Sin doble contabilización.
- RLS en cada tabla nueva. Nunca guardar número completo de tarjeta, CVV, NIP ni credenciales bancarias.
- Nunca inventar datos financieros del usuario ni poner datos personales en el repo (seed solo con catálogos).
- La IA interpreta resultados del motor; no calcula ni ejecuta movimientos de dinero.
- Al terminar un hito: correr pruebas, actualizar `docs/PROGRESS.md` y dar instrucciones de prueba.
