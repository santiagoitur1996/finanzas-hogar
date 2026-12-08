# Roadmap

MVP vertical aprobado por el usuario (2026-12-08): se entregan rebanadas completas que responden las 5 preguntas
desde el inicio, en lugar de módulos horizontales.

| Hito | Contenido | Criterios de aceptación |
|---|---|---|
| **H1 · Cimientos** | Next.js + Supabase local, auth, hogar e invitación de pareja, RLS, motor `money`, CI de pruebas | Dos usuarios en un hogar; un tercero no ve nada (prueba RLS) |
| **H2 · Cuentas y movimientos** | Cuentas, movimientos, transferencias, categorías, captura rápida, recurrentes, patrimonio | Saldo app = saldo banco; transferencia no altera ingreso/gasto (pruebas) |
| **H3 · Tarjetas y MSI** | Tarjetas, estados de cuenta, PNGI, MSI, calendario de mensualidades, simulador MSI | Ejemplos de MSI del usuario cuadran al centavo con su estado de cuenta |
| **H4 · Metas, luna de miel y StS** | Metas, apartados, aportaciones de pareja/terceros, partidas de viaje multimoneda, Safe to Spend, calendario | StS respeta pagos futuros (pruebas de horizonte); avance de meta no se duplica al pagar anticipos |
| **H5 · Dashboard e importación** | Dashboard de 5 preguntas, alertas, salud financiera, importación CSV/XLSX, exportación, onboarding | Las 5 preguntas visibles en móvil; importación con revisión y deduplicación |
| **H6 · Producción del MVP** | PWA, modo oscuro, accesibilidad, E2E, despliegue Vercel + Supabase | Uso diario real por ambos miembros |
| **H7 · Plan de quincena** | Plan por miembro (días 15/31, tope de salidas, categorías), reparto fijos → tarjetas → ahorro → salidas → margen, ingresos esperados (comisiones) con "Ya entró", recomendaciones con montos | Cada quincena dice cuánto queda de salidas por día y qué hacer con faltante o sobrante |
| Fase 4' | Proyecciones 3/6/12/24 meses, escenarios, "¿Me lo puedo permitir?" general, comparador de itinerarios, simulador cambiario | |
| Fase 5 | CFO IA (Claude con herramientas sobre el motor), resúmenes diario/semanal/mensual, Telegram/correo | |
| Fase 6 | Importación PDF, endurecimiento de seguridad, evaluación de conexión bancaria | |
