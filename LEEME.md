# OLOVER Hub

Centro de operaciones de OLOVER Studio. Es un proyecto **nuevo y separado** de Crono: tiene su propio repositorio, su propia base de datos en Supabase y su propia dirección en Vercel. Crono sigue funcionando igual mientras el Hub se construye.

**Hecho hasta ahora**

- **Inicio de sesión con Google**, solo para correos @oloverstudio.com que estén en la tabla `equipo`. Quien no esté ve "Aún no tienes acceso".
- **Seguridad en la base**: cada tabla solo se deja leer y cambiar por personas del equipo (RLS). Cotizaciones, Facturación y Productividad quedan solo para el rol `admin`.
- **Menú** con todos los módulos, e Inicio con el contador de solicitudes por revisar.
- **Solicitudes**: lista en vivo de lo que llega a solicitudes@. Revisar y enviar al cronograma es el siguiente paso.
- **Base de datos nueva**: agendas, personas (con almuerzo y habilidades), clientes (con fee y color automático), tareas **con subtareas**, horarios (varios días y varias personas por tarea), papelera de 30 días y solicitudes.
- **Lectura del correo**: función que revisa solicitudes@ cada 2 minutos y clasifica cada correo con Claude.

## Configuración, una sola vez

Lo marcado con 🔑 es privado: va solo en Supabase o Vercel, nunca en el código ni en el chat. El repositorio puede ser público, porque no contiene ninguna clave.

### 1. Repositorio en GitHub

1. Crea un repositorio vacío llamado `olover-hub`, sin README.
2. Para que Claude pueda subir el código: https://github.com/apps/claude/installations/select_target › tu cuenta › dale acceso a `olover-hub`.

### 2. Proyecto nuevo en Supabase

1. En https://supabase.com/dashboard › **New project** › nombre `olover-hub`, región **East US** (la más cercana a Colombia).
2. **SQL Editor** › pega y ejecuta `supabase/migrations/20261207000100_base.sql`.
3. Abre `supabase/seed.sql`, cambia `CAMBIAR-andre@oloverstudio.com` por tu correo real y ejecútalo.
4. **Project Settings › API**: copia el **Project URL** y la clave **anon public**. Estas dos sí pueden estar en la app.

### 3. Inicio de sesión con Google

1. En Google Cloud, usa el mismo proyecto del correo o uno nuevo. **APIs y servicios › Credenciales › Crear credenciales › ID de cliente de OAuth** › **Aplicación web**.
   - *URI de redireccionamiento autorizados*: `https://TU-PROYECTO-HUB.supabase.co/auth/v1/callback`
2. La pantalla de consentimiento debe ser tipo **Interno**: así solo entran cuentas de oloverstudio.com.
3. En Supabase › **Authentication › Sign In / Providers › Google** › actívalo y pega el ID y el secreto 🔑.
4. En Supabase › **Authentication › URL Configuration**:
   - *Site URL*: la dirección de Vercel del paso 4, por ejemplo `https://olover-hub.vercel.app`
   - *Redirect URLs*: esa misma y `http://localhost:5173`

### 4. Publicar en Vercel

1. **Add New › Project** › importa `olover-hub` desde GitHub. Vercel reconoce Vite solo.
2. En **Environment Variables** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con los valores del paso 2.4.
3. **Deploy**. Entra con tu correo: deberías ver Inicio.

Para agregar a alguien del equipo: en Supabase › **Table Editor › equipo**, agrega su correo, nombre y rol (`equipo` o `admin`).

### 5. Conectar solicitudes@

Sigue la sección del correo más abajo. Son los mismos pasos que te pasé antes, pero ahora apuntan al proyecto del Hub, no al de Crono.

## Correo: solicitudes@oloverstudio.com

1. **Gmail API**: en Google Cloud › Biblioteca › **Gmail API** › Habilitar.
2. **Permiso del buzón**:
   - Crea otro ID de cliente OAuth web con el redireccionamiento `https://developers.google.com/oauthplayground`.
   - En https://developers.google.com/oauthplayground, con **solo** la cuenta solicitudes@ abierta: ⚙ › *Use your own OAuth credentials*.
   - Usa el alcance `https://www.googleapis.com/auth/gmail.modify` › **Authorize APIs** › **Exchange authorization code for tokens** › copia el **Refresh token** 🔑.
3. **Clave del agente**: https://console.anthropic.com › API Keys 🔑.
4. **Subir la función**, desde esta carpeta con la CLI de Supabase:

```bash
supabase link --project-ref TU-PROYECTO-HUB
openssl rand -hex 24      # guarda este valor: es el CRON_SECRET 🔑
supabase secrets set GOOGLE_CLIENT_ID="..." GOOGLE_CLIENT_SECRET="..." GMAIL_REFRESH_TOKEN="..." ANTHROPIC_API_KEY="..." CRON_SECRET="..."
supabase functions deploy gmail-solicitudes --no-verify-jwt
```

5. **Programarla**: en `supabase/cron.sql`, cambia `TU-PROYECTO` por el del Hub y `EL-MISMO-CRON_SECRET` por el valor de arriba. Ejecútalo en SQL Editor.
6. **Probar**: escribe a solicitudes@. En máximo 2 minutos aparece en **Solicitudes** del Hub, y el correo queda con la etiqueta "OLOVER Hub" en Gmail.

La lista de clientes y cuáles tienen fee se lee de la tabla `clientes`: si cambias `tiene_fee` ahí, el agente lo tiene en cuenta en el siguiente correo.

## Desarrollo local

```bash
cp .env.example .env.local   # pon la URL y la clave anon del Hub
npm install
npm run dev                  # http://localhost:5173
```

## Inicio

- Para todos: Mi día (hoy, con almuerzo y reuniones), recordatorios privados, entregas próximas, avisos del estudio, quién no está esta semana (festivos, ausencias, cumpleaños) y 3 noticias del día.
- Administración además: horas asignadas del equipo esta semana, tareas en Revisión para aprobar y solicitudes por revisar.
- Activar: desplegar `supabase/functions/noticias-diarias` (sin verificar JWT) y ejecutar `supabase/PASO-INICIO.sql`.

## Cronograma

- Agenda de Administración (solo la ve administración): la de André es privada (solo ella ve sus bloques, reuniones y tareas propias); la de contabilidad la ven ella y André. Activar con `supabase/PASO-AGENDA-ADMIN.sql`.

- Agendas por horas de Animadores, Diseñadores y Proveedores, por persona o todos juntos; festivos de Colombia y almuerzo de cada persona (cada quien cambia el suyo).
- Panel de estados desplegables con tareas por cliente y subtareas; arrastrar una tarea o subtarea a la agenda la programa.
- Bloques: arrastrar para mover (de hora, día o persona), jalar el borde para alargar, Alt al soltar para copiar.
- Formulario completo: Normal, Rango (varios días, sin festivos), Recurrente, Día completo, varias personas, subtareas, instrucciones, links y entregable.
- Deshacer y rehacer; nada se guarda hasta "Guardar cambios" (o "Guardar tarea" en el formulario). Papelera de 30 días. Tarea rápida.
- Correo de la solicitud: al agendarle a alguien una tarea que salió de un correo, en máximo 2 minutos le llega ese correo (mismo hilo, con adjuntos). Al responderlo le escribe al cliente con copia a solicitudes@; si la respuesta trae el link del entregable, su parte de la tarea pasa a Revisión (tú la pasas a Terminada). Requiere `supabase/migrations/20261207000400_correo_tareas.sql`.
- Reuniones de Google Calendar como bloques blancos punteados (ver `docs/PASOS-CALENDARIO.md` para activarlo).

## Lo que sigue

1. Activar Google Calendar (pasos en `docs/PASOS-CALENDARIO.md`).
2. Vista de mes, y pasar los datos de Crono al Hub cuando el equipo esté listo para cambiarse.

## Notas crédito de Siigo

Una factura anulada con nota crédito no cuenta como venta. La sincronización con Siigo lee las notas crédito (`/v1/credit-notes`, cada una trae la factura que anula) y marca la factura (`anulada`, `nota_credito`, `nota_credito_subtotal`). Facturación descuenta ese valor de las ventas, la meta y la utilidad, la saca de cartera y de "Facturas sin cotización", y la lista en la pestaña **Anuladas**. Una cotización cuya factura se anuló vuelve a "Por facturar".

Para activarlo, una sola vez:

1. Supabase › SQL Editor › ejecuta `supabase/migrations/20261209000400_notas_credito.sql` (también deja marcadas las 19 notas crédito que existían al 8 dic 2026).
2. Sube la función: `supabase functions deploy siigo --no-verify-jwt`.
3. En Facturación pulsa **Sincronizar con Siigo**.
