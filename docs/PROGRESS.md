# Registro de avances y decisiones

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

## Siguiente: H2 · Cuentas y movimientos
Cuentas (incluye visibilidad), movimientos, transferencias sin doble conteo, categorías por defecto,
captura rápida, recurrentes, patrimonio neto e historial.

## Pendientes del usuario
- Usuario real de GitHub para `finanzas-hogar` (para subir el código).
- Respuestas de la entrevista (MSI y estados de cuenta reales = prueba de aceptación de H3).
