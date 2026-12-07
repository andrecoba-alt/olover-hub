# Conectar Google Calendar al Hub (una sola vez, ~15 minutos)

Al terminar:
- Las reuniones de cada persona del equipo aparecen solas en su agenda del Hub (bloques blancos con borde punteado), de 8 a 6, lunes a viernes, con su título.
- Lo que le agenden a Mauro en el Hub aparece solo en su Google Calendar (y si lo mueven o borran en el Hub, también allá).

Lo marcado con 🔑 es secreto: no lo envíes por chat.

## Parte 1 · Base de datos (Supabase › SQL Editor)
Pega el contenido de `supabase/migrations/20261207000300_calendario.sql` y dale **Run**.

## Parte 2 · Google Cloud (proyecto **OLOVER Hub**)
1. Buscador › **Google Calendar API** › **Habilitar**.
2. Buscador › **Cuentas de servicio** › **Crear cuenta de servicio** › nombre `olover-hub-calendario` › **Crear y continuar** › **Listo** (no necesita roles).
3. Entra a la cuenta creada:
   - Copia el **ID único** (un número largo). Lo necesitas en la parte 3.
   - Pestaña **Claves** › **Agregar clave** › **Crear clave nueva** › **JSON** › **Crear**. Se descarga un archivo 🔑.
   - Si sale un error de que la política de la organización no permite crear claves: Buscador › **Políticas de la organización** › busca **Disable service account key creation** › **Administrar política** › **Anular la política del superior** › **Desactivada** › **Guardar**, y vuelve a crear la clave.

## Parte 3 · Permiso de administradora (admin.google.com)
1. **Seguridad** › **Acceso y control de datos** › **Controles de API**.
2. Abajo: **Administrar la delegación de todo el dominio** › **Agregar nueva**.
3. **ID de cliente**: el número de la parte 2. **Permisos de OAuth**: `https://www.googleapis.com/auth/calendar` › **Autorizar**.

## Parte 4 · Supabase
1. **Edge Functions › Secrets**, agrega dos (abre el archivo JSON descargado con el Bloc de notas o TextEdit):
   - `GOOGLE_SA_EMAIL` → el valor de `client_email`
   - `GOOGLE_SA_KEY` → el valor de `private_key` completo, desde `-----BEGIN` hasta `END PRIVATE KEY-----\n` 🔑
2. **Edge Functions › Deploy a new function › Via Editor** › nombre `calendario-sync` › pega el código de `supabase/functions/calendario-sync/index.ts` › **Deploy**. En sus ajustes, apaga **Verify JWT** › **Save changes**.
3. **SQL Editor**: pega `supabase/cron-calendario.sql` y dale **Run**.

En máximo 10 minutos, las reuniones aparecen en el cronograma. Después de eso puedes borrar el archivo JSON de tu computador (ya quedó guardado en Supabase).
