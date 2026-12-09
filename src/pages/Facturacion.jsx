import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, hoyBogota, aNumero, miles } from '../lib/moneda.js';

const TABS = [
  ['por', 'Por facturar'],
  ['facturadas', 'Facturadas'],
  ['sin', 'Facturas sin cotización'],
  ['anuladas', 'Anuladas (nota crédito)'],
  ['cartera', 'Cartera'],
];

// Las facturas sin cotización solo se revisan desde que el estudio empezó a cotizar en el Hub
const DESDE_HUB = '2026-12-09';

// Una factura anulada con nota crédito ya no cuenta como venta, ni como factura vigente, ni como cartera
const esAnulada = (f) => !!f.anulada;
// Valor sin IVA que de verdad queda de la factura, descontando lo que se anuló con notas crédito (totales o parciales)
const valorNeto = (f) => Math.max(0, (Number(f.subtotal ?? f.total) || 0) - (Number(f.nota_credito_subtotal) || 0));

const dias = (desde) => Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 86400000));
const fechaCorta = (f) => (f ? new Date(f + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function Facturacion() {
  const [tab, setTab] = useState('por');
  const [cots, setCots] = useState(null);
  const [facts, setFacts] = useState(null);
  const [vinculos, setVinculos] = useState([]);
  const [clientesSiigo, setClientesSiigo] = useState([]);
  const [contactos, setContactos] = useState([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [sincronizando, setSincronizando] = useState(false);
  const [abierta, setAbierta] = useState(null);
  const [metas, setMetas] = useState([]);
  const [metasAnuales, setMetasAnuales] = useState([]);

  const cargar = useCallback(async () => {
    const [c, f, v, cs, ct] = await Promise.all([
      supabase.from('cotizaciones')
        .select('id, consecutivo, titulo, fecha, total, subtotal, respondida_at, sin_factura, sin_factura_motivo, cliente_id, clientes(id, nombre, siigo_identificacion), fact_cliente_ident, fact_contacto_nombre, fact_contacto_email, fact_centro_costos, fact_compania, fact_orden_compra, fact_sin_iva')
        .eq('estado', 'aceptada').order('respondida_at', { ascending: false, nullsFirst: false }).limit(500),
      supabase.from('siigo_facturas').select('*').order('fecha', { ascending: false }).limit(2000),
      supabase.from('cotizacion_facturas').select('cotizacion_id, factura_id').limit(5000),
      supabase.from('siigo_clientes').select('identificacion, nombre').order('nombre').limit(3000),
      supabase.from('siigo_contactos').select('*').order('ultima_vez', { ascending: false }).limit(5000),
    ]);
    const e = c.error || f.error || v.error || cs.error || ct.error;
    if (e) { setError(e.message); return; }
    const m = await supabase.from('metas_mensuales').select('mes, costos').order('mes');
    if (!m.error) setMetas(m.data);
    const ma = await supabase.from('metas_anuales').select('anio, costos');
    if (!ma.error) setMetasAnuales(ma.data);
    setError(''); setCots(c.data); setFacts(f.data); setVinculos(v.data); setClientesSiigo(cs.data); setContactos(ct.data);
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 4000); return () => clearTimeout(t); }, [aviso]);

  const sincronizar = async () => {
    setSincronizando(true); setError('');
    const { data, error: e } = await supabase.functions.invoke('siigo', { body: { accion: 'sincronizar' } });
    if (e || data?.error) { setSincronizando(false); setError(data?.error || e.message); return; }
    await supabase.rpc('refrescar_contactos');
    setSincronizando(false);
    setAviso(`Listo: ${data.facturas} facturas y ${data.clientes} clientes al día${data.anuladas ? ` (${data.anuladas} anuladas con nota crédito)` : ''}.`);
    if (data.aviso_notas) setError(`No pude leer las notas crédito de Siigo: ${data.aviso_notas}`);
    cargar();
  };

  const vigentes = useMemo(() => (facts || []).filter((f) => !esAnulada(f)), [facts]);
  const anuladas = useMemo(() => (facts || []).filter(esAnulada).sort((a, b) => String(b.nota_credito_fecha || b.fecha || '').localeCompare(String(a.nota_credito_fecha || a.fecha || ''))), [facts]);

  const porFactura = useMemo(() => {
    const m = new Map();
    vinculos.forEach((v) => m.set(v.factura_id, v.cotizacion_id));
    return m;
  }, [vinculos]);
  const facturasDeCot = useMemo(() => {
    const m = new Map();
    vigentes.forEach((f) => {
      const cid = porFactura.get(f.id);
      if (cid) m.set(cid, [...(m.get(cid) || []), f]);
    });
    return m;
  }, [vigentes, porFactura]);
  // Cotizaciones cuya factura se anuló con nota crédito: vuelven a "Por facturar" hasta que tengan otra factura
  const anuladasDeCot = useMemo(() => {
    const m = new Map();
    anuladas.forEach((f) => {
      const cid = porFactura.get(f.id);
      if (cid) m.set(cid, [...(m.get(cid) || []), f]);
    });
    return m;
  }, [anuladas, porFactura]);

  const lista = useMemo(() => {
    const por = []; const hechas = [];
    (cots || []).forEach((c) => {
      const fs = facturasDeCot.get(c.id) || [];
      if (fs.length) hechas.push({ c, fs });
      else if (!c.sin_factura) por.push(c);
    });
    return { por, hechas };
  }, [cots, facturasDeCot]);

  const frecuentes = useMemo(() => {
    const ult = new Map(); const n = new Map();
    (facts || []).forEach((f) => { if (!f.cliente_ident) return; n.set(f.cliente_ident, (n.get(f.cliente_ident) || 0) + 1); if (!ult.has(f.cliente_ident) || String(f.fecha) > String(ult.get(f.cliente_ident))) ult.set(f.cliente_ident, f.fecha); });
    return clientesSiigo.filter((c) => n.has(c.identificacion)).sort((a, b) => String(ult.get(b.identificacion)).localeCompare(String(ult.get(a.identificacion))));
  }, [facts, clientesSiigo]);
  const sinCot = useMemo(() => vigentes.filter((f) => !porFactura.has(f.id) && String(f.fecha || '') >= DESDE_HUB), [vigentes, porFactura]);
  const cartera = useMemo(() => vigentes.filter((f) => f.saldo > 0).sort((a, b) => String(a.vence || '9').localeCompare(String(b.vence || '9'))), [vigentes]);
  const hoy = hoyBogota();
  const vencida = cartera.filter((f) => f.vence && f.vence < hoy);
  const suma = (arr, fn) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
  const ultima = (facts || []).reduce((m, f) => (f.sincronizada_at > m ? f.sincronizada_at : m), '');

  const vincular = async (cot, factura) => {
    const { error: e } = await supabase.from('cotizacion_facturas').insert({ cotizacion_id: cot.id, factura_id: factura.id });
    if (e) { setError(e.message); return; }
    if (cot.cliente_id && !cot.clientes?.siigo_identificacion && factura.cliente_ident) {
      await supabase.from('clientes').update({ siigo_identificacion: factura.cliente_ident }).eq('id', cot.cliente_id);
    }
    setAbierta(null); setAviso(`${cot.consecutivo} vinculada con ${factura.nombre}.`); cargar();
  };
  const desvincular = async (cot, factura) => {
    if (!window.confirm(`¿Quitar el vínculo entre ${cot.consecutivo} y ${factura.nombre}? La factura sigue en Siigo.`)) return;
    const { error: e } = await supabase.from('cotizacion_facturas').delete().eq('cotizacion_id', cot.id).eq('factura_id', factura.id);
    if (e) setError(e.message); else cargar();
  };
  const sinFactura = async (cot) => {
    const motivo = window.prompt(`¿Por qué la ${cot.consecutivo} no necesita factura? (queda anotado)`, '');
    if (motivo === null) return;
    if (!motivo.trim()) { setError('Escribe el motivo para dejarlo registrado.'); return; }
    const { error: e } = await supabase.from('cotizaciones').update({ sin_factura: true, sin_factura_motivo: motivo.trim() }).eq('id', cot.id);
    if (e) setError(e.message); else { setAviso(`${cot.consecutivo} marcada sin factura.`); cargar(); }
  };
  const reactivar = async (cot) => {
    const { error: e } = await supabase.from('cotizaciones').update({ sin_factura: false, sin_factura_motivo: '' }).eq('id', cot.id);
    if (e) setError(e.message); else cargar();
  };

  const cargando = cots === null || facts === null;
  const exentas = (cots || []).filter((c) => c.sin_factura && !(facturasDeCot.get(c.id) || []).length);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Que nada de lo aceptado se quede sin facturar</span>
          <h1>Facturación</h1>
          <p>Cruza las cotizaciones aceptadas con las facturas de Siigo. Lo que aparece en “Por facturar” está aceptado y todavía no tiene factura vinculada. El Hub solo lee Siigo: la factura legal se sigue haciendo allá.</p>
        </div>
        <div className="actions-inline">
          <button type="button" className="btn btn-dark" disabled={sincronizando} onClick={sincronizar}>{sincronizando ? 'Sincronizando…' : 'Sincronizar con Siigo'}</button>
        </div>
      </header>
      {ultima && <small className="muted">Datos de Siigo al {new Date(ultima).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</small>}

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="resumen">
        <div className="card"><small>Aceptadas por facturar</small><b>{lista.por.length}</b><small>{cop(suma(lista.por, (c) => c.total))} con IVA</small></div>
        <div className="card"><small>Cartera por cobrar</small><b>{cop(suma(cartera, (f) => f.saldo))}</b><small>{cartera.length} facturas</small></div>
        <div className="card"><small>Cartera vencida</small><b>{cop(suma(vencida, (f) => f.saldo))}</b><small>{vencida.length} facturas</small></div>
        <div className="card"><small>Facturas sin cotización</small><b>{sinCot.length}</b><small>Revisa que no falte la cotización</small></div>
      </div>

      {!cargando && <MetaMes facts={facts} metas={metas} metasAnuales={metasAnuales} onGuardado={(m) => { setAviso(m); cargar(); }} onError={setError} />}

      <div role="tablist" aria-label="Sección" className="seg">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}<span className="count">{id === 'por' ? lista.por.length : id === 'facturadas' ? lista.hechas.length : id === 'sin' ? sinCot.length : id === 'anuladas' ? anuladas.length : cartera.length}</span>
          </button>
        ))}
      </div>

      {cargando && <div className="empty">Cargando…</div>}

      {!cargando && !facts.length && (
        <div className="empty">Todavía no hay facturas de Siigo en el Hub. Pulsa “Sincronizar con Siigo”.</div>
      )}

      {!cargando && tab === 'por' && (
        lista.por.length === 0 ? <div className="empty">Todo lo aceptado ya tiene factura. 🎉</div> : (
          <div className="stack">
            {lista.por.map((c) => (
              <div key={c.id} className="card" style={{ padding: 16 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <Link to={`/cotizaciones/${c.id}`}><b>{c.consecutivo}</b></Link> · {c.titulo || 'Sin título'}
                    <div className="muted" style={{ fontSize: 13 }}>{c.clientes?.nombre || 'Sin cliente'} · aceptada hace {dias(c.respondida_at || c.fecha)} días</div>
                  </div>
                  <b>{cop(c.total)}</b>
                  <button type="button" className="btn btn-light" onClick={() => setAbierta(abierta === c.id ? null : c.id)}>Vincular factura</button>
                  <button type="button" className="small-link" style={{ border: 0, background: 'none' }} onClick={() => sinFactura(c)}>No requiere factura</button>
                </div>
                {(anuladasDeCot.get(c.id) || []).length > 0 && (
                  <div className="alert" style={{ marginTop: 10 }}>
                    {(anuladasDeCot.get(c.id) || []).map((f) => `${f.nombre} (anulada con ${f.nota_credito || 'nota crédito'})`).join(', ')}: la factura se anuló, así que esta cotización vuelve a estar por facturar.
                  </div>
                )}
                <DatosFacturacion cot={c} clientesSiigo={clientesSiigo} frecuentes={frecuentes} contactos={contactos} onGuardado={() => { setAviso('Datos de facturación guardados.'); cargar(); }} onError={setError} />
                <PrepararFactura cot={c} onListo={(m) => { setAviso(m); cargar(); }} onError={setError} />
                {abierta === c.id && <Selector cot={c} facturas={vigentes.filter((f) => !porFactura.has(f.id))} onElegir={(f) => vincular(c, f)} />}
              </div>
            ))}
            {exentas.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary className="muted">Marcadas “sin factura” ({exentas.length})</summary>
                {exentas.map((c) => (
                  <div key={c.id} style={{ padding: '8px 0', fontSize: 14 }}>
                    <b>{c.consecutivo}</b> · {c.titulo} — <span className="muted">{c.sin_factura_motivo}</span>{' '}
                    <button type="button" className="small-link" style={{ border: 0, background: 'none' }} onClick={() => reactivar(c)}>Volver a “por facturar”</button>
                  </div>
                ))}
              </details>
            )}
          </div>
        )
      )}

      {!cargando && tab === 'facturadas' && (
        lista.hechas.length === 0 ? <div className="empty">Aún no has vinculado cotizaciones con facturas.</div> : (
          <div className="stack">
            {lista.hechas.map(({ c, fs }) => {
              const facturado = suma(fs, (f) => f.total);
              const falta = Number(c.total) - facturado;
              return (
                <div key={c.id} className="card" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <Link to={`/cotizaciones/${c.id}`}><b>{c.consecutivo}</b></Link> · {c.titulo || 'Sin título'}
                      <div className="muted" style={{ fontSize: 13 }}>{c.clientes?.nombre || 'Sin cliente'}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div>Cotizado {cop(c.total)}</div>
                      <div className="muted" style={{ fontSize: 13 }}>Facturado {cop(facturado)}</div>
                    </div>
                  </div>
                  {falta > 1000 && <div className="alert" style={{ marginTop: 10 }}>Se facturó menos de lo cotizado: faltan {cop(falta)} (con IVA). ¿Se quedó algo sin facturar?</div>}
                  {falta < -1000 && <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>Se facturó {cop(-falta)} más de lo cotizado (por ejemplo, un adicional).</div>}
                  <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 14 }}>
                    {fs.map((f) => (
                      <li key={f.id}>
                        {f.nombre} · {fechaCorta(f.fecha)} · {cop(f.total)} · {f.saldo > 0 ? `debe ${cop(f.saldo)}` : 'pagada'}{' '}
                        <button type="button" className="small-link" style={{ border: 0, background: 'none' }} onClick={() => desvincular(c, f)}>quitar vínculo</button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )
      )}

      {!cargando && tab === 'sin' && (
        <TablaFacturas filas={sinCot} vacio="Todas las facturas tienen cotización vinculada." nota={`Facturas de Siigo desde el ${fechaCorta(DESDE_HUB)} que no están vinculadas a ninguna cotización. Las anteriores a esa fecha no se cuentan. Revisa si falta la cotización.`} />
      )}
      {!cargando && tab === 'anuladas' && (
        <TablaAnuladas filas={anuladas} />
      )}
      {!cargando && tab === 'cartera' && (
        <TablaFacturas filas={cartera} vacio="No hay cartera pendiente." mostrarVence hoy={hoy} />
      )}

      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

const COLS = { fact_cliente_ident: '', fact_contacto_nombre: '', fact_contacto_email: '', fact_centro_costos: '', fact_compania: '', fact_orden_compra: '', fact_sin_iva: false };
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function mensajeError(e, data) {
  if (data?.error) return data.error;
  try { const j = await e?.context?.json?.(); if (j?.error) return j.error; } catch { /* sigue */ }
  return e?.message || 'Error desconocido';
}

function PrepararFactura({ cot, onListo, onError }) {
  const [res, setRes] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [dian, setDian] = useState(false);
  const [emitiendo, setEmitiendo] = useState(false);
  const armar = async (enviar = dian) => {
    setCargando(true); onError('');
    const { data, error: e } = await supabase.functions.invoke('siigo', { body: { accion: 'armar_factura', cotizacion_id: cot.id, enviar_dian: enviar } });
    setCargando(false);
    if (e || data?.error) { onError(await mensajeError(e, data)); return; }
    setRes(data.resumen);
  };
  const emitir = async () => {
    if (!window.confirm(`¿Crear la factura de ${cot.consecutivo} en Siigo por $${miles(res.total)}?`)) return;
    setEmitiendo(true);
    const { data, error: e } = await supabase.functions.invoke('siigo', { body: { accion: 'emitir_factura', cotizacion_id: cot.id, enviar_dian: dian, confirmado: true } });
    setEmitiendo(false);
    if (e || data?.error) { onError(await mensajeError(e, data)); return; }
    setRes(null); onListo(`Factura ${data.nombre || ''} creada en Siigo y vinculada a ${cot.consecutivo}.`);
  };
  return (
    <div style={{ marginTop: 10 }}>
      <button type="button" className="btn btn-dark" disabled={cargando} onClick={() => armar()}>{cargando ? 'Preparando…' : '2. Preparar factura'}</button>
      {res && (
        <div className="card" style={{ marginTop: 10, padding: 14 }}>
          <b>Vista previa · {res.cliente}</b>
          <table style={{ width: '100%', marginTop: 8, fontSize: 14 }}><tbody>
            {res.lineas.map((l, i) => <tr key={i}><td>{l.concepto}</td><td style={{ textAlign: 'right' }}>{l.cantidad} × ${miles(l.precio)}</td></tr>)}
            <tr><td className="muted">Subtotal</td><td style={{ textAlign: 'right' }}>${miles(res.subtotal)}</td></tr>
            <tr><td className="muted">{res.sin_iva ? 'Sin IVA' : 'IVA 19%'}</td><td style={{ textAlign: 'right' }}>${miles(res.iva)}</td></tr>
            <tr><td><b>Total</b></td><td style={{ textAlign: 'right' }}><b>${miles(res.total)}</b></td></tr>
          </tbody></table>
          <p className="muted" style={{ fontSize: 13 }}>Crédito a 30 días (vence {res.vence}) · Observaciones: {res.observaciones}</p>
          <label style={{ fontSize: 14, display: 'block', margin: '6px 0' }}><input type="checkbox" checked={dian} onChange={(e) => { setDian(e.target.checked); armar(e.target.checked); }} /> Enviar a la DIAN y al cliente al crearla (si no, queda para que la revises en Siigo)</label>
          <button type="button" className="btn btn-dark" disabled={emitiendo} onClick={emitir}>{emitiendo ? 'Creando…' : 'Confirmar y crear en Siigo'}</button>{' '}
          <button type="button" className="btn" onClick={() => setRes(null)}>Cancelar</button>
        </div>
      )}
    </div>
  );
}

function DatosFacturacion({ cot, clientesSiigo, frecuentes, contactos, onGuardado, onError }) {
  const inicial = useMemo(() => {
    const d = Object.fromEntries(Object.keys(COLS).map((k) => [k, cot[k] ?? COLS[k]]));
    if (!d.fact_cliente_ident) {
      const guardado = cot.clientes?.siigo_identificacion;
      const porNombre = clientesSiigo.find((x) => cot.clientes?.nombre && norm(x.nombre) === norm(cot.clientes.nombre));
      d.fact_cliente_ident = guardado || porNombre?.identificacion || '';
    }
    return d;
  }, [cot, clientesSiigo]);
  const [d, setD] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setD(inicial), [inicial]);

  const cliente = clientesSiigo.find((x) => x.identificacion === d.fact_cliente_ident);
  const delCliente = contactos.filter((x) => x.cliente_ident === d.fact_cliente_ident);
  const esSura = norm(cliente?.nombre || cot.clientes?.nombre).includes('sura');
  const faltan = [];
  if (!d.fact_cliente_ident) faltan.push('cliente de Siigo');
  if (esSura && (!d.fact_contacto_nombre || !d.fact_contacto_email)) faltan.push('contacto (nombre y correo)');
  const cambiar = (k, v) => setD({ ...d, [k]: v });
  const elegirContacto = (c) => setD({ ...d, fact_contacto_nombre: c.nombre, fact_contacto_email: c.email, fact_centro_costos: d.fact_centro_costos || c.centro_costos });
  const guardar = async () => {
    setGuardando(true);
    const { error: e } = await supabase.from('cotizaciones').update({ ...d, fact_contacto_email: d.fact_contacto_email.trim().toLowerCase() }).eq('id', cot.id);
    setGuardando(false);
    if (e) onError(e.message); else { setAbierto(false); onGuardado(); }
  };

  return (
    <div style={{ marginTop: 10 }}>
      <button type="button" className="btn" onClick={() => setAbierto(!abierto)}>
        {abierto ? 'Ocultar datos de facturación' : '1. Llenar datos de facturación'}
      </button>
      {!abierto && <span className="muted" style={{ fontSize: 13, marginLeft: 8 }}>{faltan.length ? `Faltan: ${faltan.join(', ')}` : `Listo · ${cliente?.nombre || ''}${d.fact_sin_iva ? ' · sin IVA' : ''}`}</span>}
      {abierto && (
        <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
          <label className="field">Cliente (de Siigo)
            <input list={'cs-' + cot.id} placeholder="Escribe para buscar…" value={cliente ? `${cliente.nombre} · ${cliente.identificacion}` : d.fact_cliente_ident}
              onChange={(e) => {
                const t = e.target.value; const f = clientesSiigo.find((x) => `${x.nombre} · ${x.identificacion}` === t);
                cambiar('fact_cliente_ident', f ? f.identificacion : t);
              }} />
            <datalist id={'cs-' + cot.id}>{[...frecuentes, ...clientesSiigo.filter((x) => !frecuentes.includes(x))].map((x) => <option key={x.identificacion} value={`${x.nombre} · ${x.identificacion}`} />)}</datalist>
                      </label>
          <label className="field">Contacto (elige uno anterior o escribe)
            <input list={'ct-' + cot.id} placeholder={delCliente.length ? 'Contactos anteriores de este cliente' : 'Nombre completo'} value={d.fact_contacto_nombre}
              onChange={(e) => { const c = delCliente.find((x) => x.nombre === e.target.value); if (c) elegirContacto(c); else cambiar('fact_contacto_nombre', e.target.value); }} />
            <datalist id={'ct-' + cot.id}>{delCliente.map((x) => <option key={x.email} value={x.nombre}>{x.email}</option>)}</datalist>
          </label>
          <label className="field">Correo del contacto<input type="email" value={d.fact_contacto_email} onChange={(e) => cambiar('fact_contacto_email', e.target.value)} /></label>
          <label className="field">Centro de costos (si lo dan)<input value={d.fact_centro_costos} onChange={(e) => cambiar('fact_centro_costos', e.target.value)} /></label>
          <label className="field">Orden de compra (opcional)<input value={d.fact_orden_compra} onChange={(e) => cambiar('fact_orden_compra', e.target.value)} /></label>
          <label className="field">IVA de esta factura
            <select value={d.fact_sin_iva ? 'no' : 'si'} onChange={(e) => cambiar('fact_sin_iva', e.target.value === 'no')}>
              <option value="si">Con IVA (19%)</option>
              <option value="no">Sin IVA</option>
            </select>
          </label>
          <div><button type="button" className="btn btn-dark" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar datos'}</button></div>
        </div>
      )}
    </div>
  );
}

const MESES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dosD = (n) => String(n).padStart(2, '0');

function MetaMes({ facts, metas, metasAnuales, onGuardado, onError }) {
  const hoy = hoyBogota();
  const anioHoy = Number(hoy.slice(0, 4));
  const mesHoy = Number(hoy.slice(5, 7));
  const [anio, setAnio] = useState(anioHoy);
  const [vista, setVista] = useState(mesHoy); // 1-12 = un mes, 0 = todo el año
  const [editando, setEditando] = useState(false);
  const [txt, setTxt] = useState('');

  // Meta de un mes: la guardada para ese mes o, si no hay, la más reciente anterior
  const metaDe = (clave) => {
    const propia = metas.find((m) => String(m.mes).slice(0, 7) === clave);
    if (propia) return Number(propia.costos) || 0;
    const previa = [...metas].filter((m) => String(m.mes).slice(0, 7) < clave).pop();
    return Number(previa?.costos) || 0;
  };
  const claveMes = (m) => `${anio}-${dosD(m)}`;
  const valor = valorNeto;

  const anios = [...new Set([anioHoy, ...(facts || []).map((f) => Number(String(f.fecha || '').slice(0, 4))).filter(Boolean)])].sort((a, b) => b - a);
  const esAnio = vista === 0;
  const delPeriodo = (facts || []).filter((f) => (esAnio ? String(f.fecha || '').slice(0, 4) === String(anio) : String(f.fecha || '').slice(0, 7) === claveMes(vista)));
  const ventas = delPeriodo.filter((f) => !esAnulada(f));
  const anuladasPeriodo = delPeriodo.filter(esAnulada);
  const restado = anuladasPeriodo.reduce((a, f) => a + (Number(f.subtotal ?? f.total) || 0), 0);
  const vendido = ventas.reduce((a, f) => a + valor(f), 0);

  // Meta del periodo: en un mes, la de ese mes; en el año, la meta anual si ya está definida y, si no, la suma de las metas mensuales
  const sumaMeses = Array.from({ length: 12 }, (_, k) => metaDe(claveMes(k + 1))).reduce((a, b) => a + b, 0);
  const anualDefinida = Number(metasAnuales.find((m) => Number(m.anio) === anio)?.costos) || 0;
  const meta = esAnio ? (anualDefinida || sumaMeses) : metaDe(claveMes(vista));
  const costosCorridos = meta;
  const pct = meta > 0 ? Math.round((vendido / meta) * 100) : 0;
  const utilidad = meta > 0 ? Math.max(0, vendido - costosCorridos) : 0;
  const pctUtil = vendido > 0 ? Math.round((utilidad / vendido) * 100) : 0;
  const periodo = esAnio ? `el año ${anio}` : `${MESES_LARGO[vista - 1]} ${anio}`;

  // Semáforo de la meta: rojo → naranja → amarillo → verde
  const tono = pct >= 80 ? { barra: '#1F9D55', texto: '#15803D' } : pct >= 50 ? { barra: '#F2B705', texto: '#A16207' } : pct >= 25 ? { barra: '#F97316', texto: '#C2410C' } : { barra: '#DC2626', texto: '#B91C1C' };

  const guardar = async () => {
    const q = esAnio
      ? supabase.from('metas_anuales').upsert({ anio, costos: aNumero(txt), updated_at: new Date().toISOString() })
      : supabase.from('metas_mensuales').upsert({ mes: claveMes(vista) + '-01', costos: aNumero(txt), updated_at: new Date().toISOString() });
    const { error: e } = await q;
    if (e) { onError(e.message); return; }
    setEditando(false); onGuardado(esAnio ? `Meta del año ${anio} guardada.` : `Meta de ${MESES_LARGO[vista - 1]} ${anio} guardada.`);
  };
  const barra = (valorPct, color) => (
    <div style={{ height: 8, borderRadius: 99, background: 'var(--line)', overflow: 'hidden', margin: '8px 0 4px' }}>
      <div style={{ width: Math.min(100, valorPct) + '%', height: '100%', background: color }} />
    </div>
  );

  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
        <small className="muted">Ver:</small>
        <select value={vista} onChange={(e) => { setVista(Number(e.target.value)); setEditando(false); }} aria-label="Mes">
          {MESES_LARGO.map((n, k) => <option key={n} value={k + 1}>{n.charAt(0).toUpperCase() + n.slice(1)}</option>)}
          <option value={0}>Todo el año</option>
        </select>
        <select value={anio} onChange={(e) => { setAnio(Number(e.target.value)); setEditando(false); }} aria-label="Año">
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div className="resumen" style={{ marginTop: 8 }}>
        <div className="card">
          <small>Ventas de {periodo}</small>
          <b>{cop(vendido)}</b>
          <small>{ventas.length} facturas emitidas {esAnio ? 'en el año' : 'ese mes'} (sin IVA)</small>
          {anuladasPeriodo.length > 0 && <small className="muted">No incluye {anuladasPeriodo.length} {anuladasPeriodo.length === 1 ? 'factura anulada' : 'facturas anuladas'} con nota crédito ({cop(restado)}).</small>}
        </div>
        <div className="card">
          <small>{esAnio ? `Meta del año ${anio}${anualDefinida ? '' : ' (suma de las metas mensuales)'}` : 'Meta para cubrir costos de operación'}</small>
          {editando ? (
            <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
              <input autoFocus inputMode="numeric" placeholder="Ej.: 40.000.000" value={txt} onChange={(e) => setTxt(aNumero(e.target.value) ? miles(aNumero(e.target.value)) : '')} style={{ flex: 1, minWidth: 120 }} />
              <button type="button" className="btn btn-dark" onClick={guardar}>Guardar</button>
              <button type="button" className="small-link" style={{ border: 0, background: 'none' }} onClick={() => setEditando(false)}>Cancelar</button>
            </div>
          ) : meta > 0 ? (
            <>
              <b style={{ color: tono.texto }}>{pct}%</b>
              {barra(pct, tono.barra)}
              <small>{cop(vendido)} de {cop(meta)}{pct < 100 ? ` · faltan ${cop(meta - vendido)}` : ' · meta cumplida'}</small>
            </>
          ) : <small>Aún no hay meta definida.</small>}
          {!editando && <div><button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => { const actual = esAnio ? anualDefinida : meta; setTxt(actual ? miles(actual) : ''); setEditando(true); }}>{esAnio ? (anualDefinida ? 'Editar meta del año' : 'Definir meta del año') : (meta > 0 ? 'Editar meta' : 'Definir meta')}</button></div>}
          {esAnio && anualDefinida > 0 && sumaMeses > 0 && <small className="muted">Metas mensuales sumadas: {cop(sumaMeses)}</small>}
        </div>
        <div className="card">
          <small>Utilidad de {periodo}</small>
          {meta > 0 ? (
            <>
              <b>{cop(utilidad)}</b>
              <small>{utilidad > 0 ? `${pctUtil}% de lo facturado, una vez cubiertos los costos${esAnio ? ' del año' : ''}` : 'Se empieza a contar cuando se cubran los costos'}</small>
            </>
          ) : <small>Se calcula cuando haya meta de costos.</small>}
        </div>
      </div>
    </>
  );
}

function Selector({ cot, facturas, onElegir }) {
  const [q, setQ] = useState('');
  const ident = cot.clientes?.siigo_identificacion;
  const orden = useMemo(() => {
    const t = q.trim().toLowerCase();
    return facturas
      .map((f) => {
        let s = 0;
        if (Math.abs(f.total - Number(cot.total)) <= 1) s += 3;
        if (ident && f.cliente_ident === ident) s += 2;
        if (f.fecha && f.fecha >= cot.fecha) s += 1;
        return { f, s };
      })
      .filter(({ f }) => !t || `${f.nombre} ${f.cliente_nombre} ${f.total}`.toLowerCase().includes(t))
      .sort((a, b) => b.s - a.s || String(b.f.fecha).localeCompare(String(a.f.fecha)))
      .slice(0, 8);
  }, [facturas, q, cot, ident]);
  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--line-2)', paddingTop: 12 }}>
      <input placeholder="Buscar por cliente, número de factura o valor…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
      {orden.length === 0 && <div className="muted">No encontré facturas sin vincular.</div>}
      {orden.map(({ f, s }) => (
        <div key={f.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '6px 0', fontSize: 14, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 200 }}>
            <b>{f.nombre}</b> · {f.cliente_nombre || f.cliente_ident} · {fechaCorta(f.fecha)}
            {s >= 3 && <span className="chip est-aceptada" style={{ marginLeft: 8 }}>Mismo valor</span>}
          </span>
          <b>{cop(f.total)}</b>
          <button type="button" className="btn btn-dark" onClick={() => onElegir(f)}>Vincular</button>
        </div>
      ))}
    </div>
  );
}

function TablaFacturas({ filas, vacio, nota, mostrarVence, hoy }) {
  if (!filas.length) return <div className="empty">{vacio}</div>;
  return (
    <>
      {nota && <p className="muted">{nota}</p>}
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="tabla">
          <thead><tr><th>Factura</th><th>Cliente</th><th>Fecha</th>{mostrarVence && <th>Vence</th>}<th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Saldo</th></tr></thead>
          <tbody>
            {filas.slice(0, 300).map((f) => (
              <tr key={f.id}>
                <td>{f.url_publica ? <a href={f.url_publica} target="_blank" rel="noreferrer">{f.nombre}</a> : f.nombre}</td>
                <td>{f.cliente_nombre || f.cliente_ident}</td>
                <td>{fechaCorta(f.fecha)}</td>
                {mostrarVence && <td style={{ color: f.vence && f.vence < hoy ? '#b42318' : undefined }}>{fechaCorta(f.vence)}</td>}
                <td style={{ textAlign: 'right' }}>{cop(f.total)}</td>
                <td style={{ textAlign: 'right' }}>{f.saldo > 0 ? cop(f.saldo) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TablaAnuladas({ filas }) {
  if (!filas.length) return <div className="empty">No hay facturas anuladas con nota crédito.</div>;
  const total = filas.reduce((a, f) => a + (Number(f.subtotal ?? f.total) || 0), 0);
  return (
    <>
      <p className="muted">Facturas que se anularon con nota crédito en Siigo. No cuentan como ventas. Revisa que el trabajo se haya vuelto a facturar (si no, quedó sin cobrar). En total: {cop(total)} sin IVA en {filas.length} {filas.length === 1 ? 'factura' : 'facturas'}.</p>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="tabla">
          <thead><tr><th>Factura</th><th>Cliente</th><th>Fecha</th><th>Nota crédito</th><th>Fecha nota</th><th style={{ textAlign: 'right' }}>Sin IVA</th></tr></thead>
          <tbody>
            {filas.slice(0, 300).map((f) => (
              <tr key={f.id}>
                <td>{f.url_publica ? <a href={f.url_publica} target="_blank" rel="noreferrer">{f.nombre}</a> : f.nombre}</td>
                <td>{f.cliente_nombre || f.cliente_ident}</td>
                <td>{fechaCorta(f.fecha)}</td>
                <td>{f.nota_credito || '—'}</td>
                <td>{fechaCorta(f.nota_credito_fecha)}</td>
                <td style={{ textAlign: 'right' }}>{cop(f.subtotal ?? f.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
