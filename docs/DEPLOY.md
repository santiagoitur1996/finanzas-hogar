# Despliegue: Supabase (nube) + Vercel

Guía para poner Brújula en producción. Ningún paso requiere guardar secretos en el repositorio.
Tiempo estimado: 30–45 minutos. Costo: planes gratuitos de Supabase y Vercel (ver PRD §Costos).

## 1. Proyecto de Supabase
1. En <https://supabase.com/dashboard> crea un proyecto (región: `us-east-1` o la más cercana a México).
   Guarda la contraseña de la base de datos en tu gestor de contraseñas.
2. Desde tu computadora, en la carpeta del repo:
   ```bash
   npx supabase login
   npx supabase link --project-ref <REF_DEL_PROYECTO>
   npx supabase db push          # aplica todas las migraciones de supabase/migrations
   ```
   `db push` solo crea estructura y catálogos; no hay datos personales en las migraciones.
   Antes, `npx supabase db push --dry-run` lista las migraciones pendientes sin aplicar nada.
   Después, verifica con el script de solo lectura `supabase/verify.sql` (SQL Editor → pegar → Run):
   todas las filas deben decir `ok = true` y la fila `TOTAL` debe indicar `0 fallas`.
   Si el proyecto se creó sin "exponer automáticamente las tablas nuevas", la migración `20261208000007` concede
   los permisos que la Data API necesita; sin ella la app recibe 403 en todas las tablas aunque RLS esté bien.
   Las categorías por defecto se siembran al crear cada hogar, así que antes del primer registro la tabla está vacía.
3. **Authentication → URL Configuration**
   - *Site URL*: `https://<tu-dominio>` (p. ej. `https://brujula.vercel.app`).
   - *Redirect URLs*: `https://<tu-dominio>/auth/confirmar` (y, si usarás vistas previas,
     `https://*-<tu-equipo>.vercel.app/auth/confirmar`).
4. **Authentication → Sign In / Providers → Email**: deja activado *Confirm email*.
5. **Authentication → Emails → Confirm signup**: cambia el enlace de la plantilla para que funcione aunque el correo
   se abra en otro navegador o en el celular:
   ```html
   <a href="{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=signup">Confirmar mi correo</a>
   ```
   (Sin este cambio también funciona, pero solo si abres el enlace en el mismo navegador donde te registraste.)
6. **Project Settings → API Keys**: copia la *Project URL* y la *Publishable key* (`sb_publishable_…`).
   Nunca uses la *secret key* en la app: todo pasa por RLS con la sesión del usuario.
7. Opcional y recomendado: **Authentication → Rate limits** con los valores por defecto, y
   **Auth → Attack Protection** con protección de contraseñas filtradas.

## 2. Proyecto de Vercel
1. En <https://vercel.com/new> importa el repositorio de GitHub. Framework: Next.js (se detecta solo).
2. Variables de entorno (Production y Preview):

   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key de Supabase |
   | `NEXT_PUBLIC_SITE_URL` | `https://<tu-dominio>` (sin `/` final; se usa en enlaces de invitación y confirmación) |

3. Despliega. Cada push a `main` publica en producción; cada PR crea una vista previa.
4. Node.js: Vercel usa la versión LTS actual; el proyecto requiere 22+.

## 3. Verificación después de desplegar
1. Abre `https://<tu-dominio>/registro`, crea tu cuenta y confirma el correo → llegas a *Crea tu hogar*.
2. Crea el hogar, ve a **Ajustes → Invitar a mi pareja** y comparte el enlace; tu pareja se registra con el correo
   invitado y se une.
3. En el celular: abre el sitio en Safari (iPhone: *Compartir → Agregar a inicio*) o Chrome (Android: *Instalar app*).
   Debe abrir en pantalla completa con el ícono de la brújula.
4. Revisa que los encabezados de seguridad estén activos:
   ```bash
   curl -sI https://<tu-dominio>/login | grep -iE "content-security|x-frame|strict-transport"
   ```

## 4. Seguridad en producción (ya incluida en el código)
- CSP sin terceros (`connect-src 'self'`: el navegador nunca habla directo con Supabase), `frame-ancestors 'none'`,
  HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (sin cámara, micrófono, ubicación ni pagos).
- El service worker solo guarda la página "Sin conexión"; ninguna cifra financiera queda en el dispositivo.
- RLS en todas las tablas; inserciones con invariantes solo por funciones `SECURITY DEFINER`.
- Respaldo: **Ajustes → Tus datos → Descargar JSON** (además de los respaldos diarios del plan de Supabase).

## 5. CI
`.github/workflows/ci.yml` corre lint, typecheck, pruebas (con Supabase local para RLS) y build en cada push y PR.
Las migraciones nuevas se aplican con `npx supabase db push` después de fusionar a `main`
(antes de que el código que las usa llegue a producción: haz el `db push` primero si la migración es compatible
hacia atrás, que es la norma en este repo).
