# Pruebas E2E (navegador)

Recorren los flujos de cada hito contra la app real con Supabase local. Crean usuarios nuevos en cada corrida.

```bash
npm run db:start
npm run build && npx next start -p 3000
node e2e/h1.mjs   # auth, hogar, invitación de pareja
node e2e/h2.mjs   # cuentas, movimientos, transferencias, conciliación, recurrentes, privacidad
node e2e/h3.mjs   # tarjetas, PNGI, pago, estado de cuenta, MSI, liberación, simulador (correr entre el día 6 y 24)
node e2e/h4.mjs   # metas, apartados, luna de miel multimoneda, pago desde el apartado, Safe to Spend, calendario, selección tras error
node e2e/h5.mjs   # primeros pasos, importación CSV/XLSX (duplicados, traspaso, deshacer), Inicio, salud, exportación
```

Requiere Playwright con Chromium (`npx playwright install chromium` si no lo tienes).
Variables opcionales: `E2E_BASE` (URL de la app), `E2E_SHOTS` (carpeta de capturas).
