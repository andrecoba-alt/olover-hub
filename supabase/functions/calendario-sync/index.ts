// OLOVER Hub · Sincroniza Google Calendar con el cronograma.
//
// Cada 10 minutos (ver supabase/cron-calendario.sql):
//  1. Lee el calendario de cada persona del equipo y copia sus eventos (de 8 a 6, lunes a viernes)
//     a la tabla eventos_calendario, que el cronograma muestra como bloques de reunión.
//  2. Para quien tenga sincronizar_calendario = 'ambos' (Mauro), crea, mueve o borra en su
//     Google Calendar los bloques que le agenden en el Hub.
//
// Usa una cuenta de servicio con delegación de dominio (la autoriza la administradora de
// Google Workspace una sola vez). Variables:
//   GOOGLE_SA_JSON   → el archivo JSON completo de la cuenta de servicio (lo más fácil)
//   o bien GOOGLE_SA_EMAIL (client_email) y GOOGLE_SA_KEY (private_key) por separado
//   GOOGLE_SA_KEY    → private_key del mismo archivo
//   CRON_SECRET      → el mismo de la función del correo
// SUPABASE_URL y la clave de servidor ya vienen dentro de Supabase.

import { createClient } from "npm:@supabase/supabase-js@2";

const ZONA = "America/Bogota";
const OFFSET = "-05:00"; // Colombia no tiene horario de verano
const DIAS_ATRAS = 7;
const DIAS_ADELANTE = 60;
const MARCA = "olover_horario_id"; // así reconocemos los eventos que creó el Hub

const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Falta la variable ${k}`);
  return v;
};

// Credenciales de la cuenta de servicio: el JSON completo, o correo y llave por separado.
function cuentaServicio(): { email: string; llave: string } {
  const json = Deno.env.get("GOOGLE_SA_JSON");
  if (json) {
    const j = JSON.parse(json.trim());
    return { email: j.client_email, llave: j.private_key };
  }
  return { email: env("GOOGLE_SA_EMAIL"), llave: env("GOOGLE_SA_KEY").trim().replace(/^"|"$/g, "") };
}


function claveServidor(): string {
  const vieja = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (vieja) return vieja;
  const nueva = Deno.env.get("SUPABASE_SECRET_KEY");
  if (nueva) return nueva;
  try {
    const varias = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const una = varias.default ?? Object.values(varias)[0];
    if (typeof una === "string" && una) return una;
  } catch { /* sigue abajo */ }
  throw new Error("Falta la clave de servidor de Supabase");
}

// ---- Fechas en hora de Colombia ----------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");
const isoDia = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const aBogota = (fechaHora: string) => new Date(new Date(fechaHora).getTime() - 5 * 3600 * 1000); // usar getUTC*
const hoyBogota = () => isoDia(aBogota(new Date().toISOString()));
const sumarDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoDia(d); };

// Partes de un evento con hora dentro de la jornada (8 a 18), una por día hábil que toque.
function tramosLaborales(inicio: string, fin: string) {
  const a = aBogota(inicio), b = aBogota(fin);
  const out: { fecha: string; hora: number; horas: number }[] = [];
  for (let d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate())); d <= b; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const fecha = isoDia(d);
    const desde = fecha === isoDia(a) ? a.getUTCHours() + a.getUTCMinutes() / 60 : 0;
    const hasta = fecha === isoDia(b) ? b.getUTCHours() + b.getUTCMinutes() / 60 : 24;
    const h1 = Math.max(8, Math.floor(desde));
    const h2 = Math.min(18, Math.ceil(hasta));
    if (h2 > h1) out.push({ fecha, hora: h1, horas: Math.min(10, h2 - h1) });
  }
  return out;
}

// ---- Google: cuenta de servicio con delegación de dominio --------------------------------

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let s = ""; bytes.forEach((x) => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

let llavePrivada: CryptoKey | null = null;
async function llave(): Promise<CryptoKey> {
  if (llavePrivada) return llavePrivada;
  const pem = cuentaServicio().llave.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  llavePrivada = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  return llavePrivada;
}

// Token para actuar sobre el calendario de `email` (delegación de dominio).
async function tokenPara(email: string): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const datos = b64url(JSON.stringify({
    iss: cuentaServicio().email, sub: email, scope: "https://www.googleapis.com/auth/calendar",
    aud: "https://oauth2.googleapis.com/token", iat: ahora, exp: ahora + 3600,
  }));
  const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await llave(), new TextEncoder().encode(`${cabecera}.${datos}`)));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${cabecera}.${datos}.${b64url(firma)}` }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google no dio acceso a ${email} (${r.status}): ${j.error_description ?? j.error}`);
  return j.access_token;
}

async function cal<T>(token: string, ruta: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/${ruta}`, {
    ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (r.status === 204 || r.status === 410) return {} as T; // borrado o ya no existe
  if (!r.ok) throw new Error(`Calendar ${r.status} en ${ruta.split("?")[0]}: ${(await r.text()).slice(0, 300)}`);
  return r.json() as Promise<T>;
}

type Evento = {
  id: string; status?: string; summary?: string; transparency?: string; hangoutLink?: string; htmlLink?: string;
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
};

async function eventos(token: string, desde: string, hasta: string): Promise<Evento[]> {
  const out: Evento[] = [];
  let page = "";
  do {
    const q = new URLSearchParams({
      timeMin: `${desde}T00:00:00${OFFSET}`, timeMax: `${hasta}T23:59:59${OFFSET}`,
      singleEvents: "true", orderBy: "startTime", maxResults: "2500", timeZone: ZONA, showDeleted: "false",
    });
    if (page) q.set("pageToken", page);
    const r = await cal<{ items?: Evento[]; nextPageToken?: string }>(token, `events?${q}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken ?? "";
  } while (page);
  return out;
}

// ---- Proceso principal --------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return new Response("No autorizado", { status: 401 });
  const db = createClient(env("SUPABASE_URL"), claveServidor(), { auth: { persistSession: false } });
  const desde = sumarDias(hoyBogota(), -DIAS_ATRAS);
  const hasta = sumarDias(hoyBogota(), DIAS_ADELANTE);
  const resumen: Record<string, unknown> = { personas: 0, eventos: 0, creados: 0, actualizados: 0, borrados: 0, errores: [] as string[] };
  const errores = resumen.errores as string[];

  const { data: personas, error } = await db.from("personas").select("id, nombre, email, sincronizar_calendario")
    .eq("activo", true).neq("sincronizar_calendario", "no").not("email", "is", null);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  for (const p of personas ?? []) {
    try {
      const token = await tokenPara(p.email);
      const lista = await eventos(token, desde, hasta);
      resumen.personas = (resumen.personas as number) + 1;

      // 1. Eventos de Google → Hub (sin los que creó el propio Hub)
      const filas: Record<string, unknown>[] = [];
      for (const e of lista) {
        if (e.status === "cancelled" || !e.start?.dateTime || !e.end?.dateTime) continue; // sin todo el día
        if (e.extendedProperties?.private?.[MARCA]) continue;
        if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
        for (const t of tramosLaborales(e.start.dateTime, e.end.dateTime)) {
          filas.push({ persona_id: p.id, gcal_id: e.id, fecha: t.fecha, hora: t.hora, horas: t.horas,
            titulo: (e.summary || "Ocupado").slice(0, 200), enlace: e.hangoutLink || e.htmlLink || null, actualizado: new Date().toISOString() });
        }
      }
      if (filas.length) {
        const { error: e1 } = await db.from("eventos_calendario").upsert(filas, { onConflict: "persona_id,gcal_id,fecha" });
        if (e1) throw e1;
      }
      // Quitar lo que ya no está en su calendario
      const { data: guardados } = await db.from("eventos_calendario").select("id, gcal_id, fecha").eq("persona_id", p.id).gte("fecha", desde).lte("fecha", hasta);
      const vigentes = new Set(filas.map((f) => `${f.gcal_id}|${f.fecha}`));
      const viejos = (guardados ?? []).filter((g) => !vigentes.has(`${g.gcal_id}|${g.fecha}`)).map((g) => g.id);
      if (viejos.length) await db.from("eventos_calendario").delete().in("id", viejos);
      resumen.eventos = (resumen.eventos as number) + filas.length;

      // 2. Hub → Google, solo para quien sincroniza en los dos sentidos (Mauro)
      if (p.sincronizar_calendario === "ambos") {
        const delHub = new Map(lista.filter((e) => e.extendedProperties?.private?.[MARCA]).map((e) => [e.extendedProperties!.private![MARCA], e]));
        const { data: hs, error: e2 } = await db.from("horarios")
          .select("id, fecha, hora, horas, gcal_event_id, tareas!inner(id, titulo, instrucciones, eliminada_at, padre_id, clientes(nombre))")
          .eq("persona_id", p.id).gte("fecha", desde).lte("fecha", hasta);
        if (e2) throw e2;
        const madres = new Map<string, string>();
        const idsMadre = [...new Set((hs ?? []).map((h: any) => h.tareas?.padre_id).filter(Boolean))];
        if (idsMadre.length) {
          const { data: ms } = await db.from("tareas").select("id, titulo").in("id", idsMadre);
          (ms ?? []).forEach((m) => madres.set(m.id, m.titulo));
        }
        const activos = new Set<string>();
        for (const h of (hs ?? []) as any[]) {
          if (h.tareas?.eliminada_at) continue;
          activos.add(h.id);
          const madre = h.tareas.padre_id ? madres.get(h.tareas.padre_id) : null;
          const titulo = madre ? `${h.tareas.titulo} · ${madre}` : h.tareas.titulo;
          const cuerpo = {
            summary: titulo,
            description: [h.tareas.clientes?.nombre ? `Cliente: ${h.tareas.clientes.nombre}` : "", h.tareas.instrucciones || "", "Agendado desde OLOVER Hub: https://olover-hub.vercel.app/cronograma"].filter(Boolean).join("\n\n"),
            start: { dateTime: `${h.fecha}T${pad(h.hora)}:00:00${OFFSET}`, timeZone: ZONA },
            end: { dateTime: `${h.fecha}T${pad(h.hora + h.horas)}:00:00${OFFSET}`, timeZone: ZONA },
            extendedProperties: { private: { [MARCA]: h.id } },
          };
          const ya = delHub.get(h.id);
          if (!ya) {
            const nuevo = await cal<{ id: string }>(token, "events", { method: "POST", body: JSON.stringify(cuerpo) });
            await db.from("horarios").update({ gcal_event_id: nuevo.id, gcal_sync_at: new Date().toISOString() }).eq("id", h.id);
            resumen.creados = (resumen.creados as number) + 1;
          } else if (ya.summary !== cuerpo.summary || aBogota(ya.start?.dateTime ?? "").getTime() !== aBogota(cuerpo.start.dateTime).getTime() || aBogota(ya.end?.dateTime ?? "").getTime() !== aBogota(cuerpo.end.dateTime).getTime()) {
            await cal(token, `events/${ya.id}`, { method: "PATCH", body: JSON.stringify(cuerpo) });
            resumen.actualizados = (resumen.actualizados as number) + 1;
          }
        }
        // Lo que se borró o se movió a otra persona en el Hub, se quita del calendario
        for (const [hid, e] of delHub) {
          if (!activos.has(hid)) {
            await cal(token, `events/${e.id}`, { method: "DELETE" });
            resumen.borrados = (resumen.borrados as number) + 1;
          }
        }
      }
    } catch (e) {
      errores.push(`${p.nombre}: ${(e as Error).message}`);
    }
  }
  return Response.json(resumen, { status: errores.length && !(resumen.personas as number) ? 500 : 200 });
});
