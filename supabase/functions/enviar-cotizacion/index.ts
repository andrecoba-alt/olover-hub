// OLOVER Hub · Envía una cotización (con su PDF) al cliente desde solicitudes@oloverstudio.com.
// Si la cotización viene de una solicitud, el correo sale como RESPUESTA en el mismo hilo del cliente.
// Solo lo puede usar administración (se revisa con la sesión de quien llama).
//
// Usa los mismos secretos que gmail-solicitudes (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GMAIL_REFRESH_TOKEN).
// Subir con: supabase functions deploy enviar-cotizacion --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const BUZON = "solicitudes@oloverstudio.com";
const DOMINIO = "@oloverstudio.com";
const TOPE_PDF = 12 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Falta la variable ${k}`);
  return v;
};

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

// ---- Utilidades de correo (las mismas de gmail-solicitudes) ---------------------------------

const escaparHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function base64Bytes(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const base64Texto = (t: string) => base64Bytes(new TextEncoder().encode(t));
const enLineas = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n");
const encabezado = (t: string) => (/^[\x20-\x7e]*$/.test(t) ? t : `=?UTF-8?B?${base64Texto(t)}?=`);
const correosDe = (lista: string): string[] =>
  [...lista.matchAll(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((x) => x[0].toLowerCase());
const correoValido = (c: unknown): c is string => typeof c === "string" && /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(c);

type Parte = { headers?: { name: string; value: string }[] };
type Mensaje = { id: string; threadId: string; payload: Parte };
const cabecera = (m: Mensaje, n: string) =>
  m.payload.headers?.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value ?? "";

async function tokenGoogle(): Promise<string> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: env("GMAIL_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Google no dio acceso (${r.status}): ${j.error_description ?? j.error}`);
  return j.access_token;
}

async function gmail<T>(token: string, ruta: string): Promise<T> {
  const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${ruta}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!r.ok) throw new Error(`Gmail ${r.status} en ${ruta}: ${await r.text()}`);
  return r.json() as Promise<T>;
}

// ---- Proceso ---------------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);

  try {
    const db = createClient(env("SUPABASE_URL"), claveServidor(), { auth: { persistSession: false } });

    // 1) ¿Quién llama? Debe ser administración.
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: eu } = await db.auth.getUser(jwt);
    const quien = u?.user?.email?.toLowerCase();
    if (eu || !quien) return responder({ error: "Tu sesión venció. Entra de nuevo al Hub." }, 401);
    const { data: adm } = await db.from("equipo").select("email").eq("email", quien).eq("activo", true).eq("rol", "admin").maybeSingle();
    if (!adm) return responder({ error: "Solo administración puede enviar cotizaciones." }, 403);

    // 2) Datos de la solicitud
    const b = await req.json();
    const para: string[] = Array.isArray(b.para) ? b.para.map((x: string) => String(x).trim().toLowerCase()) : [];
    const cc: string[] = Array.isArray(b.cc) ? b.cc.map((x: string) => String(x).trim().toLowerCase()) : [];
    if (!para.length || ![...para, ...cc].every(correoValido)) return responder({ error: "Revisa los correos del cliente." }, 400);
    const pdf = String(b.pdf_base64 ?? "");
    if (!pdf.startsWith("JVBER")) return responder({ error: "El PDF no es válido." }, 400);
    if (pdf.length * 0.75 > TOPE_PDF) return responder({ error: "El PDF pesa demasiado." }, 400);
    const nombrePdf = String(b.nombre_pdf || "Cotizacion.pdf").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 100) || "Cotizacion.pdf";
    const mensaje = String(b.mensaje ?? "").slice(0, 6000);

    const { data: cot } = await db.from("cotizaciones").select("id, consecutivo, titulo, estado, solicitud_id").eq("id", b.cotizacion_id).maybeSingle();
    if (!cot) return responder({ error: "No encontré la cotización." }, 404);
    if (cot.estado !== "borrador" && cot.estado !== "enviada") return responder({ error: `Esta cotización ya está ${cot.estado}.` }, 400);
    const { count } = await db.from("cotizacion_items").select("id", { count: "exact", head: true }).eq("cotizacion_id", cot.id);
    if (!count) return responder({ error: "La cotización no tiene ítems." }, 400);

    // 3) ¿Sale como respuesta en el hilo del cliente?
    const token = await tokenGoogle();
    let threadId: string | null = null;
    let asunto = String(b.asunto || `Cotización ${cot.consecutivo}`).slice(0, 300);
    let enReplyTo = "";
    let referencias = "";
    if (cot.solicitud_id) {
      const { data: sol } = await db.from("solicitudes").select("gmail_id, thread_id, asunto").eq("id", cot.solicitud_id).maybeSingle();
      if (sol?.thread_id) {
        const hilo = await gmail<{ messages: Mensaje[] }>(token, `threads/${sol.thread_id}?format=metadata&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=Message-Id&metadataHeaders=References&metadataHeaders=From`);
        const msgs = hilo.messages ?? [];
        const deFuera = (m: Mensaje) => !correosDe(cabecera(m, "From")).some((c) => c.endsWith(DOMINIO));
        const base = [...msgs].reverse().find(deFuera) ?? msgs.find((m) => m.id === sol.gmail_id) ?? msgs[0];
        if (base) {
          threadId = sol.thread_id;
          const asuntoBase = cabecera(base, "Subject") || sol.asunto || asunto;
          asunto = /^(re|rv|fw|fwd):/i.test(asuntoBase) ? asuntoBase : `Re: ${asuntoBase}`;
          enReplyTo = cabecera(base, "Message-ID") || cabecera(base, "Message-Id");
          referencias = [cabecera(base, "References"), enReplyTo].filter(Boolean).join(" ").trim();
        }
      }
    }

    // 4) Cuerpo del correo
    const parrafos = mensaje.split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${escaparHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#101523">${parrafos}</div>`;

    const sep = `olover_${crypto.randomUUID().replace(/-/g, "")}`;
    const cab = [
      `From: ${encabezado("OLOVER Studio")} <${BUZON}>`,
      `To: ${para.join(", ")}`,
      ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
      `Reply-To: ${BUZON}`,
      `Subject: ${encabezado(asunto)}`,
      ...(enReplyTo ? [`In-Reply-To: ${enReplyTo}`, `References: ${referencias}`] : []),
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${sep}"`,
    ];
    let crudo = cab.join("\r\n") + "\r\n\r\n";
    crudo += `--${sep}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${enLineas(base64Texto(html))}`;
    crudo += `--${sep}\r\nContent-Type: application/pdf; name="${encabezado(nombrePdf)}"\r\nContent-Disposition: attachment; filename="${encabezado(nombrePdf)}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${enLineas(pdf)}`;
    crudo += `--${sep}--\r\n`;

    const limite = `olover_up_${crypto.randomUUID().replace(/-/g, "")}`;
    const metadatos = threadId ? { threadId } : {};
    const cuerpo = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadatos)}\r\n` +
      `--${limite}\r\nContent-Type: message/rfc822\r\n\r\n${crudo}\r\n--${limite}--`;
    const r = await fetch("https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${limite}` },
      body: cuerpo,
    });
    if (!r.ok) return responder({ error: `Gmail no envió el correo (${r.status}). ${(await r.text()).slice(0, 200)}` }, 502);

    // 5) Solo ahora, con el correo ya enviado, la cotización pasa a "enviada"
    await db.from("cotizaciones").update({
      estado: "enviada", enviada_at: new Date().toISOString(), enviada_a: [...para, ...cc].join(", "),
    }).eq("id", cot.id);

    return responder({ ok: true, en_hilo: !!threadId });
  } catch (e) {
    return responder({ error: (e as Error).message }, 500);
  }
});
