// OLOVER Hub · Conexión SOLO LECTURA con Siigo Nube.
// Acciones: "armar_factura" (vista previa, no escribe), "emitir_factura" (crea la factura en Siigo, requiere confirmado:true), "probar" (verifica credenciales) y "sincronizar" (copia facturas y clientes de Siigo al Hub; no cambia nada en Siigo).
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


// ---------- Facturar (escribe en Siigo SOLO con confirmación explícita desde el Hub) ----------
const FV = { documento: 28418, vendedor: 361, credito: 3224, iva19: 7528, iva0: 14019, codigo: "SER01", dias: 30 };
const CUENTA = "- Consignar a cuenta de ahorros Bancolombia persona jurídica: 25300016926";

async function armarFactura(db: any, cotId: string, enviarDian: boolean) {
  const { data: c, error } = await db.from("cotizaciones").select("*, clientes(nombre)").eq("id", cotId).single();
  if (error || !c) throw new Error("No encontré la cotización");
  if (c.estado !== "aceptada") throw new Error("Solo se factura una cotización aceptada");
  if (!c.fact_cliente_ident) throw new Error("Falta elegir el cliente de Siigo en 'Datos de facturación'");
  const { data: cli } = await db.from("siigo_clientes").select("nombre").eq("identificacion", c.fact_cliente_ident).maybeSingle();
  const { data: ya } = await db.from("cotizacion_facturas").select("factura_id").eq("cotizacion_id", cotId);
  if (ya?.length) throw new Error("Esta cotización ya tiene una factura vinculada");
  const { data: its } = await db.from("cotizacion_items").select("concepto, precio, cantidad").eq("cotizacion_id", cotId).order("posicion");
  if (!its?.length) throw new Error("La cotización no tiene ítems");
  const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const esSura = norm(cli?.nombre ?? "").includes("sura");
  if (esSura && (!c.fact_contacto_nombre || !c.fact_contacto_email)) throw new Error("Para SURA es obligatorio el contacto (nombre completo y correo)");
  const impuesto = c.fact_sin_iva ? FV.iva0 : FV.iva19;
  const tasa = c.fact_sin_iva ? 0 : 0.19;
  const lineas = its.map((i: any) => ({ concepto: String(i.concepto).trim(), cantidad: Number(i.cantidad), precio: Math.round(Number(i.precio)) }));
  const base = lineas.reduce((a: number, l: any) => a + l.precio * l.cantidad, 0);
  const rec = Number(c.recargo) || 0;
  if (rec > 0) lineas.push({ concepto: `Recargo por urgencia (${Math.round(rec * 100)}%)`, cantidad: 1, precio: Math.round(base * rec) });
  const subtotal = lineas.reduce((a: number, l: any) => a + l.precio * l.cantidad, 0);
  const total = Math.round(subtotal * (1 + tasa));
  const partes = [CUENTA];
  if (c.fact_compania) partes.push(`Compañía: ${c.fact_compania}`);
  if (c.fact_centro_costos) partes.push(`Centro de costos: ${c.fact_centro_costos}`);
  if (c.fact_contacto_nombre) partes.push(`Contacto: ${c.fact_contacto_nombre}${c.fact_contacto_email ? " / " + c.fact_contacto_email : ""}`);
  if (c.fact_orden_compra) partes.push(`Orden de compra: N° ${c.fact_orden_compra}`);
  const hoy = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const vence = new Date(Date.now() - 5 * 3600e3 + FV.dias * 864e5).toISOString().slice(0, 10);
  const payload = {
    document: { id: FV.documento },
    date: hoy,
    customer: { identification: c.fact_cliente_ident, branch_office: 0 },
    seller: FV.vendedor,
    stamp: { send: enviarDian },
    observations: partes.join(" - "),
    items: lineas.map((l: any) => ({
      code: FV.codigo,
      description: l.concepto.slice(0, 250),
      quantity: l.cantidad,
      price: l.precio,
      taxes: [{ id: impuesto }],
    })),
    payments: [{ id: FV.credito, value: total, due_date: vence }],
  };
  return { payload, resumen: { cotizacion: c.consecutivo, cliente: cli?.nombre ?? c.fact_cliente_ident, lineas, subtotal, iva: total - subtotal, total, sin_iva: !!c.fact_sin_iva, vence, observaciones: payload.observations, enviar_dian: enviarDian } };
}

// Valor sin IVA: total menos el IVA de los renglones. Si Siigo no trae renglones, queda vacío y el Hub usa el total.
const subtotalSinIva = (f: any): number | null => {
  const items = Array.isArray(f.items) ? f.items : null;
  if (!items || !items.length) return null;
  const iva = items.reduce((a: number, it: any) => a + (Array.isArray(it.taxes) ? it.taxes : []).filter((t: any) => /iva/i.test(String(t.type ?? t.name ?? ""))).reduce((x: number, t: any) => x + (Number(t.value) || 0), 0), 0);
  return Math.round((Number(f.total) || 0) - iva);
};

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
      const nc = await siigo(token, "/v1/credit-notes?page=1&page_size=1");
      return responder({
        ok: true,
        notas_credito: { status: nc.status, total: nc.json?.pagination?.total_results ?? null, forma: forma(nc.json?.results?.[0]) },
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
        const real = (t: unknown) => { const x = String(t ?? "").trim(); return x && !/^no aplica$/i.test(x) ? x : ""; };
        const nombre = real(Array.isArray(c.name) ? c.name.join(" ") : c.name) || real(c.commercial_name) || String(c.identification ?? "");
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
          subtotal: subtotalSinIva(f),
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
      // Notas crédito: cada una trae la factura que anula (invoice.id / invoice.name).
      // Si Siigo no deja leerlas, las facturas se sincronizan igual y se conservan las marcas que ya había.
      let notasCredito: any[] = [];
      let avisoNotas = "";
      try { notasCredito = await todo("/v1/credit-notes"); } catch (e) { avisoNotas = (e as Error).message; }
      const porId = new Map(filasFacturas.map((f) => [f.id, f]));
      const porNombre = new Map(filasFacturas.map((f) => [f.nombre, f]));
      const acumulado = new Map<string, { nombres: string[]; fecha: string | null; sub: number; total: number }>();
      notasCredito.forEach((n) => {
        const f = porId.get(String(n.invoice?.id ?? "")) ?? porNombre.get(String(n.invoice?.name ?? ""));
        if (!f) return;
        const total = Math.round(Number(n.total) || 0);
        const baseFactura = Number(f.subtotal ?? f.total) || 0;
        // Valor sin IVA de la nota; si Siigo no trae renglones, se calcula en proporción a la factura
        const sub = subtotalSinIva(n) ?? (f.total > 0 ? Math.round(total * (baseFactura / f.total)) : total);
        const a = acumulado.get(f.id) ?? { nombres: [], fecha: null, sub: 0, total: 0 };
        a.nombres.push(String(n.name ?? ""));
        const d = dia(n.date);
        if (d && (!a.fecha || d > a.fecha)) a.fecha = d;
        a.sub += sub; a.total += total;
        acumulado.set(f.id, a);
      });
      const filasNotas = [...acumulado.entries()].map(([id, a]) => {
        const f = porId.get(id)!;
        const base = Number(f.subtotal ?? f.total) || 0;
        return { id, anulada: a.sub >= base - 1, nota_credito: a.nombres.join(", "), nota_credito_fecha: a.fecha, nota_credito_subtotal: a.sub, nota_credito_total: a.total };
      });
      for (let i = 0; i < filasNotas.length; i += 200) {
        const { error } = await db.from("siigo_facturas").upsert(filasNotas.slice(i, i + 200));
        if (error) throw new Error(error.message);
      }
      return responder({ ok: true, facturas: filasFacturas.length, clientes: filasClientes.length, notas_credito: notasCredito.length, anuladas: filasNotas.filter((x) => x.anulada).length, aviso_notas: avisoNotas || undefined });
    }
    if (b.accion === "armar_factura") {
      const { resumen } = await armarFactura(db, String(b.cotizacion_id), !!b.enviar_dian);
      return responder({ ok: true, resumen });
    }
    if (b.accion === "emitir_factura") {
      if (b.confirmado !== true) return responder({ error: "Falta la confirmación" }, 400);
      const { payload, resumen } = await armarFactura(db, String(b.cotizacion_id), !!b.enviar_dian);
      const token = await tokenSiigo();
      const r = await fetch(`${API}/v1/invoices`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Partner-Id": PARTNER, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.id) return responder({ error: `Siigo no creó la factura (${r.status}): ${JSON.stringify(j).slice(0, 600)}` }, 502);
      await db.from("siigo_facturas").upsert({ id: String(j.id), nombre: String(j.name ?? ""), fecha: payload.date, cliente_ident: payload.customer.identification, cliente_nombre: resumen.cliente, total: resumen.total, subtotal: resumen.subtotal, saldo: resumen.total, vence: resumen.vence, estado_dian: String(j.stamp?.status ?? ""), observaciones: payload.observations.slice(0, 2000), url_publica: String(j.public_url ?? ""), sincronizada_at: new Date().toISOString() });
      await db.from("cotizacion_facturas").insert({ cotizacion_id: String(b.cotizacion_id), factura_id: String(j.id), creado_por: quien });
      return responder({ ok: true, nombre: j.name ?? "", id: j.id });
    }
    return responder({ error: "Acción desconocida" }, 400);
  } catch (e) {
    return responder({ error: (e as Error).message }, 500);
  }
});
