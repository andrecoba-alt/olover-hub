// OLOVER Hub · Conexión SOLO LECTURA con Siigo Nube.
// Acciones: "probar" (verifica credenciales) y "sincronizar" (copia facturas y clientes de Siigo al Hub; no cambia nada en Siigo).
// Solo administración (se revisa con la sesión de quien llama). Secretos: SIIGO_USERNAME, SIIGO_ACCESS_KEY.
// Subir con: supabase functions deploy siigo --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://api.siigo.com";
const PARTNER = "OLOVERHub";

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

async function tokenSiigo(): Promise<string> {
  const r = await fetch(`${API}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Partner-Id": PARTNER },
    body: JSON.stringify({ username: env("SIIGO_USERNAME"), access_key: env("SIIGO_ACCESS_KEY") }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Siigo no dio acceso (${r.status}). Revisa usuario y clave.`);
  return j.access_token;
}

async function siigo(token: string, ruta: string): Promise<{ status: number; json: any }> {
  const r = await fetch(`${API}${ruta}`, { headers: { Authorization: `Bearer ${token}`, "Partner-Id": PARTNER, "Content-Type": "application/json" } });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

// Describe la forma de un objeto sin mostrar sus valores
function forma(v: unknown, prof = 0): unknown {
  if (Array.isArray(v)) return v.length ? [forma(v[0], prof + 1)] : [];
  if (v && typeof v === "object" && prof < 3) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forma(x, prof + 1)]));
  return v === null ? "null" : typeof v;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);
  try {
    const db = createClient(env("SUPABASE_URL"), claveServidor(), { auth: { persistSession: false } });
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: eu } = await db.auth.getUser(jwt);
    const quien = u?.user?.email?.toLowerCase();
    if (eu || !quien) return responder({ error: "Tu sesión venció. Entra de nuevo al Hub." }, 401);
    const { data: adm } = await db.from("equipo").select("email").eq("email", quien).eq("activo", true).eq("rol", "admin").maybeSingle();
    if (!adm) return responder({ error: "Solo administración puede consultar Siigo." }, 403);

    const b = await req.json().catch(() => ({}));
    if (b.accion === "probar") {
      const token = await tokenSiigo();
      const f = await siigo(token, "/v1/invoices?page=1&page_size=1");
      const c = await siigo(token, "/v1/customers?page=1&page_size=1");
      return responder({
        ok: true,
        facturas: { status: f.status, total: f.json?.pagination?.total_results ?? null, forma: forma(f.json?.results?.[0]) },
        clientes: { status: c.status, total: c.json?.pagination?.total_results ?? null },
        error_facturas: f.status >= 400 ? f.json : undefined,
      });
    }
    if (b.accion === "sincronizar") {
      const token = await tokenSiigo();
      const todo = async (ruta: string) => {
        const filas: any[] = [];
        for (let pagina = 1; pagina <= 60; pagina++) {
          const r = await siigo(token, `${ruta}?page=${pagina}&page_size=100`);
          if (r.status >= 400) throw new Error(`Siigo respondió ${r.status} en ${ruta}`);
          const res = r.json?.results ?? [];
          filas.push(...res);
          if (res.length < 100) break;
        }
        return filas;
      };
      const clientes = await todo("/v1/customers");
      const mapaClientes = new Map<string, string>();
      const unicos = new Map<string, { identificacion: string; nombre: string }>();
      clientes.forEach((c) => {
        const nombre = String(c.commercial_name || (Array.isArray(c.name) ? c.name.join(" ") : c.name) || "").trim();
        const ident = String(c.identification ?? "").trim();
        if (!ident) return;
        if (!mapaClientes.get(ident)) mapaClientes.set(ident, nombre);
        if (!unicos.has(ident)) unicos.set(ident, { identificacion: ident, nombre });
      });
      const filasClientes = [...unicos.values()];
      const facturas = await todo("/v1/invoices");
      const dia = (v: unknown) => (typeof v === "string" && v.length >= 10 ? v.slice(0, 10) : null);
      const vistas = new Set<string>();
      const filasFacturas = facturas.filter((f) => !vistas.has(String(f.id)) && vistas.add(String(f.id))).map((f) => {
        const ident = String(f.customer?.identification ?? "").trim();
        const vencimientos = (f.payments ?? []).map((x: any) => dia(x.due_date)).filter(Boolean).sort();
        return {
          id: String(f.id),
          nombre: String(f.name ?? ""),
          fecha: dia(f.date),
          cliente_ident: ident,
          cliente_nombre: mapaClientes.get(ident) ?? "",
          total: Math.round(Number(f.total) || 0),
          saldo: Math.round(Number(f.balance) || 0),
          vence: vencimientos.length ? vencimientos[vencimientos.length - 1] : null,
          estado_dian: String(f.stamp?.status ?? ""),
          observaciones: String(f.observations ?? "").slice(0, 2000),
          url_publica: String(f.public_url ?? ""),
          sincronizada_at: new Date().toISOString(),
        };
      });
      for (let i = 0; i < filasClientes.length; i += 200) {
        const { error } = await db.from("siigo_clientes").upsert(filasClientes.slice(i, i + 200));
        if (error) throw new Error(error.message);
      }
      for (let i = 0; i < filasFacturas.length; i += 200) {
        const { error } = await db.from("siigo_facturas").upsert(filasFacturas.slice(i, i + 200));
        if (error) throw new Error(error.message);
      }
      return responder({ ok: true, facturas: filasFacturas.length, clientes: filasClientes.length });
    }
    return responder({ error: "Acción desconocida" }, 400);
  } catch (e) {
    return responder({ error: (e as Error).message }, 500);
  }
});
