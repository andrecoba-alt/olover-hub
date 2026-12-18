import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../auth/AuthGate.jsx';
import { cop, fechaLarga, hoyBogota, totales } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';
import { CATEGORIAS, areaDeCategoria, categoriaDe } from '../lib/categorias.js';
import { cargarLogo, cargarMarca, generarCotizacionPdf, nombreArchivoPdf, pdfBase64, pdfBlobUrl } from '../lib/cotizacionPdf.js';
import { cargarTarifarioCliente } from './Tarifarios.jsx';

const ESTADOS = [
  ['borrador', 'Borradores'],
  ['enviada', 'Enviadas'],
  ['aceptada', 'Aceptadas'],
  ['rechazada', 'Rechazadas'],
];
const ETIQUETA = { borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', rechazada: 'Rechazada' };

// ============================================================
// Lista
// ============================================================
export default function Cotizaciones() {
  const [estado, setEstado] = useState('borrador');
  const [filas, setFilas] = useState(null);
  const [conteos, setConteos] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      supabase.from('cotizaciones').select('id, consecutivo, titulo, fecha, estado, total, clientes(nombre)')
        .eq('estado', estado).order('anio', { ascending: false }).order('numero', { ascending: false }).limit(200)
        .then(({ data, error: e }) => { if (!vivo) return; if (e) setError(e.message); else { setError(''); setFilas(data); } });
      Promise.all(ESTADOS.map(([id]) => supabase.from('cotizaciones').select('id', { count: 'exact', head: true }).eq('estado', id)))
        .then((rs) => vivo && setConteos(Object.fromEntries(rs.map((r, i) => [ESTADOS[i][0], r.count || 0]))));
    };
    setFilas(null);
    cargar();
    const canal = supabase.channel('hub-cotizaciones-' + estado)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotizaciones' }, cargar).subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, [estado]);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Nada se ejecuta sin cotización</span>
          <h1>Cotizaciones</h1>
          <p>Arma la cotización con tu base de servicios, apruébala y márcala como enviada. Al enviarla desde aquí, le llega al cliente como respuesta a su solicitud, con el PDF adjunto.</p>
        </div>
        <div className="actions-inline">
          <Link className="btn btn-light" to="/cotizaciones/tarifas">Tarifas</Link>
          <Link className="btn btn-light" to="/cotizaciones/tarifarios">Tarifarios por cliente</Link>
          <Link className="btn btn-dark" to="/cotizaciones/nueva"><span style={{ color: 'var(--lime)' }}>+</span> Nueva cotización</Link>
        </div>
      </header>

      <div role="tablist" aria-label="Estado" className="seg">
        {ESTADOS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={estado === id} className={estado === id ? 'on' : ''} onClick={() => setEstado(id)}>
            {label}<span className="count">{conteos[id] ?? '–'}</span>
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {filas === null && !error && <div className="empty">Cargando…</div>}
      {filas && filas.length === 0 && <div className="empty">No hay cotizaciones aquí.</div>}
      {filas && filas.length > 0 && (
        <div className="tabla-wrap">
          <table className="tabla">
            <thead><tr><th>Consecutivo</th><th>Fecha</th><th>Cotización</th><th>Cliente</th><th className="num">Total</th><th>Estado</th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  <td><Link to={`/cotizaciones/${f.id}`}><b>{f.consecutivo}</b></Link></td>
                  <td>{fechaLarga(f.fecha)}</td>
                  <td>{f.titulo || <span className="muted">Sin nombre</span>}</td>
                  <td>{f.clientes?.nombre || <span className="muted">—</span>}</td>
                  <td className="num">{cop(f.total)}</td>
                  <td><span className={'chip est-' + f.estado}>{ETIQUETA[f.estado]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ============================================================
// Editor de una cotización (nueva o existente)
// ============================================================
let clave = 0;
const filaVacia = () => ({ k: ++clave, servicio_id: null, concepto: '', precio: 0, cantidad: 1, notas: '', link: '' });

export function CotizacionEditor() {
  const { id } = useParams();
  const nueva = id === 'nueva';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { perfil } = useAuth();

  const [cat, setCat] = useState(null);
  const [cot, setCot] = useState(null);
  const [items, setItems] = useState([filaVacia()]);
  const [tarifa, setTarifa] = useState(null); // tarifario del cliente elegido (si tiene)
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [sucio, setSucio] = useState(false);
  const [sol, setSol] = useState(null);
  const [envio, setEnvio] = useState(null); // formulario de envío; null = cerrado
  const [nuevoCliente, setNuevoCliente] = useState(null); // nombre del cliente que se está agregando; null = cerrado

  useEffect(() => { let vivo = true; cargarTarifarioCliente(cot?.cliente_id).then((x) => { if (vivo) setTarifa(x); }).catch(() => {}); return () => { vivo = false; }; }, [cot?.cliente_id]);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const [s, c, a] = await Promise.all([
        supabase.from('servicios').select('id, nombre, valor').eq('activo', true).order('posicion').order('nombre'),
        supabase.from('clientes').select('id, nombre, sin_iva').eq('activo', true).order('posicion'),
        supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
      ]);
      const e = s.error || c.error || a.error;
      if (e) { setError(e.message); return; }
      if (!vivo) return;
      setCat({ servicios: s.data, clientes: c.data, ajustes: a.data });

      if (nueva) {
        let base = { titulo: '', atencion: '', cliente_id: '', solicitud_id: null, prioridad_urgente: false, notas: '', estado: 'borrador', fecha: hoyBogota(), iva: Number(a.data.iva ?? 0.19) };
        const solId = params.get('solicitud');
        let sol0 = null;
        if (solId) {
          // Si la solicitud ya tiene su cotización (se crea sola), se abre esa en vez de hacer otra.
          const { data: ya } = await supabase.from('cotizaciones').select('id').eq('solicitud_id', solId).limit(1).maybeSingle();
          if (ya) { navigate(`/cotizaciones/${ya.id}`, { replace: true }); return; }
          const { data } = await supabase.from('solicitudes').select('id, titulo, asunto, cliente, remitente_nombre, remitente_email').eq('id', solId).single();
          if (data) {
            sol0 = data;
            const cli = c.data.find((x) => x.nombre === data.cliente);
            base = { ...base, solicitud_id: data.id, titulo: data.titulo || data.asunto || '', cliente_id: cli?.id || '', iva: cli?.sin_iva ? 0 : base.iva };
          }
        }
        if (vivo) setCot(base);
        if (sol0 && vivo) setSol(sol0);
      } else {
        const { data, error: e2 } = await supabase.from('cotizaciones').select('*').eq('id', id).single();
        if (e2) { setError('No encontré esta cotización.'); return; }
        const { data: its } = await supabase.from('cotizacion_items').select('*').eq('cotizacion_id', id).order('posicion');
        if (!vivo) return;
        if (data.solicitud_id) {
          const { data: so } = await supabase.from('solicitudes').select('id, asunto, remitente_nombre, remitente_email').eq('id', data.solicitud_id).single();
          if (vivo && so) setSol(so);
        }
        setCot({ ...data, cliente_id: data.cliente_id || '' });
        setItems(its && its.length ? its.map((x) => ({ k: ++clave, ...x })) : [filaVacia()]);
      }
    })();
    return () => { vivo = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  // Borradores y aceptadas se pueden editar (en las aceptadas el cambio no cambia el estado)
  const editable = cot && (cot.estado === 'borrador' || cot.estado === 'aceptada');
  const aceptada = cot && cot.estado === 'aceptada';
  const recargo = cot ? (cot.prioridad_urgente ? Number(cat?.ajustes.recargo_prioridad ?? 0) : 0) : 0;
  const ivaTasa = cot && cot.iva !== undefined && cot.iva !== null ? Number(cot.iva) : Number(cat?.ajustes.iva ?? 0.19);
  const sinIva = ivaTasa === 0;
  const ivaNormal = Number(cat?.ajustes.iva ?? 0.19);
  const t = useMemo(() => totales(items, recargo, ivaTasa), [items, recargo, ivaTasa]);

  const cambiarCot = (campo, valor) => { setCot((c) => ({ ...c, [campo]: valor })); setSucio(true); };
  const cambiarItem = (k, parche) => { setItems((arr) => arr.map((it) => (it.k === k ? { ...it, ...parche } : it))); setSucio(true); };

  // Agrega un cliente a la lista (sirve en todo el Hub: cotizaciones, solicitudes y cronograma) y lo deja elegido.
  const agregarCliente = async () => {
    const nombre = (nuevoCliente || '').trim().replace(/\s+/g, ' ');
    if (!nombre) return;
    const ya = cat.clientes.find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
    if (ya) { cambiarCot('cliente_id', ya.id); setNuevoCliente(null); setAviso(`${ya.nombre} ya estaba en la lista: quedó elegido.`); return; }
    setError('');
    const { data: todos } = await supabase.from('clientes').select('id, nombre, activo, posicion');
    const inactivo = (todos || []).find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
    let fila = null;
    if (inactivo) {
      const r = await supabase.from('clientes').update({ activo: true }).eq('id', inactivo.id).select('id, nombre').single();
      if (r.error) { setError('No se pudo agregar el cliente: ' + r.error.message); return; }
      fila = r.data;
    } else {
      const posicion = Math.max(0, ...(todos || []).map((c) => c.posicion || 0)) + 1;
      const r = await supabase.from('clientes').insert({ nombre, posicion }).select('id, nombre').single();
      if (r.error) { setError('No se pudo agregar el cliente: ' + r.error.message); return; }
      fila = r.data;
    }
    setCat((c) => ({ ...c, clientes: [...c.clientes, fila] }));
    cambiarCot('cliente_id', fila.id);
    setNuevoCliente(null);
    setAviso(`Cliente ${fila.nombre} agregado.`);
  };

  // Precio de un servicio: el del tarifario del cliente si lo tiene; si no, el estándar.
  const precioServicio = (s) => { const it = tarifa?.items?.[s.id]; return it && it.precio !== null && it.precio !== undefined ? Number(it.precio) : Number(s.valor); };
  const elegirServicio = (k, texto) => {
    const s = cat.servicios.find((x) => x.nombre.toLowerCase() === texto.trim().toLowerCase());
    if (s) cambiarItem(k, { servicio_id: s.id, concepto: s.nombre, precio: precioServicio(s), ...(tarifa?.items?.[s.id]?.nota ? { notas: tarifa.items[s.id].nota } : {}) });
    else cambiarItem(k, { servicio_id: null, concepto: texto });
  };

  const guardar = async () => {
    const validos = items.filter((it) => it.concepto.trim());
    if (!validos.length) { setError('Agrega al menos un ítem a la cotización.'); return null; }
    setGuardando(true); setError('');
    try {
      const calc = totales(validos, recargo, ivaTasa);
      const campos = {
        titulo: cot.titulo.trim(), atencion: (cot.atencion || '').trim(), cliente_id: cot.cliente_id || null, solicitud_id: cot.solicitud_id || null,
        prioridad_urgente: !!cot.prioridad_urgente, recargo, iva: ivaTasa, fact_sin_iva: ivaTasa === 0, subtotal: calc.subtotal, total: calc.total, notas: cot.notas || '',
      };
      let cotId = id;
      if (nueva) {
        const anio = Number(cot.fecha.slice(0, 4));
        let creada = null;
        for (let intento = 0; intento < 3 && !creada; intento += 1) {
          const { data: num, error: en } = await supabase.rpc('siguiente_cotizacion', { p_anio: anio });
          if (en) throw en;
          const r = await supabase.from('cotizaciones').insert({ ...campos, anio, numero: num, fecha: cot.fecha, creada_por: perfil.email }).select('id').single();
          if (!r.error) creada = r.data;
          else if (r.error.code !== '23505') throw r.error;
        }
        if (!creada) throw new Error('No se pudo asignar el consecutivo. Intenta de nuevo.');
        cotId = creada.id;
      } else {
        const { error: eu } = await supabase.from('cotizaciones').update(campos).eq('id', id);
        if (eu) throw eu;
      }
      // Primero se insertan los ítems nuevos y luego se borran los viejos: así nunca queda la cotización vacía.
      const { data: viejos } = nueva ? { data: [] } : await supabase.from('cotizacion_items').select('id').eq('cotizacion_id', cotId);
      const { error: ei } = await supabase.from('cotizacion_items').insert(validos.map((it, i) => ({
        cotizacion_id: cotId, posicion: i, servicio_id: it.servicio_id, concepto: it.concepto.trim(),
        precio: Math.round(Number(it.precio) || 0), cantidad: Number(it.cantidad) || 1, notas: it.notas || '', link: it.link || '',
      })));
      if (ei) throw ei;
      if (viejos && viejos.length) await supabase.from('cotizacion_items').delete().in('id', viejos.map((v) => v.id));
      setSucio(false);
      setAviso('Cotización guardada.');
      if (nueva) navigate(`/cotizaciones/${cotId}`, { replace: true });
      else {
        const { data: its } = await supabase.from('cotizacion_items').select('*').eq('cotizacion_id', cotId).order('posicion');
        setItems(its.map((x) => ({ k: ++clave, ...x })));
        setCot((c) => ({ ...c, iva: ivaTasa, recargo }));
      }
      return cotId;
    } catch (e) {
      setError('No se pudo guardar: ' + (e.message || e));
      return null;
    } finally { setGuardando(false); }
  };

  const eliminar = async () => {
    const txt = cot.estado === 'aceptada'
      ? `La ${cot.consecutivo} está ACEPTADA. ¿Seguro que quieres eliminarla? No se puede deshacer.`
      : `¿Eliminar la ${cot.consecutivo}? No se puede deshacer.`;
    if (!window.confirm(txt)) return;
    setGuardando(true); setError('');
    const { error: e } = await supabase.from('cotizaciones').delete().eq('id', id);
    if (e) { setError(e.message); setGuardando(false); return; }
    navigate('/cotizaciones', { replace: true });
  };

  const pasarA = async (nuevoEstado, mensaje) => {
    let objetivo = id;
    if (sucio || nueva) { objetivo = await guardar(); if (!objetivo) return; }
    setGuardando(true); setError('');
    const parche = { estado: nuevoEstado };
    if (nuevoEstado === 'enviada') parche.enviada_at = new Date().toISOString();
    if (nuevoEstado === 'aceptada' || nuevoEstado === 'rechazada') parche.respondida_at = new Date().toISOString();
    if (nuevoEstado === 'borrador') { parche.enviada_at = null; parche.respondida_at = null; }
    const { error: e } = await supabase.from('cotizaciones').update(parche).eq('id', objetivo);
    if (e) { setError(e.message); setGuardando(false); return; }
    if (nuevoEstado === 'aceptada' && cot.solicitud_id) {
      await supabase.from('solicitudes').update({ estado: 'cronograma' }).eq('id', cot.solicitud_id).eq('estado', 'cotizacion');
    }
    const { data: fresca } = await supabase.from('cotizaciones').select('*').eq('id', objetivo).single();
    if (fresca) setCot({ ...fresca, cliente_id: fresca.cliente_id || '' });
    setAviso(mensaje);
    setGuardando(false);
  };

  // ---------- PDF y envío ----------
  const traerFresca = async (cotId) => {
    const [{ data: c }, { data: its }] = await Promise.all([
      supabase.from('cotizaciones').select('*').eq('id', cotId).single(),
      supabase.from('cotizacion_items').select('*').eq('cotizacion_id', cotId).order('posicion'),
    ]);
    return { c, its: its || [] };
  };
  const armarPdf = async (c, its) => {
    const [logo, marca] = await Promise.all([cargarLogo().catch(() => null), cargarMarca().catch(() => null)]);
    const nombre = cat.clientes.find((x) => x.id === c.cliente_id)?.nombre || '';
    return generarCotizacionPdf({ cot: c, items: its, clienteNombre: nombre, ajustes: cat.ajustes, logo, marca });
  };
  const descargarPdf = async () => {
    try {
      const { c, its } = await traerFresca(id);
      (await armarPdf(c, its)).save(nombreArchivoPdf(c));
    } catch (e) { setError('No se pudo generar el PDF: ' + (e.message || e)); }
  };
  const verPdf = async () => {
    const ventana = window.open('', '_blank'); // se abre en el mismo clic para que el navegador no la bloquee
    try {
      const { c, its } = await traerFresca(envio.cotId);
      const doc = await armarPdf(c, its);
      if (ventana) ventana.location.href = pdfBlobUrl(doc);
      else doc.save(nombreArchivoPdf(c));
    } catch (e) { if (ventana) ventana.close(); setEnvio((x) => ({ ...x, error: 'No se pudo generar el PDF: ' + (e.message || e) })); }
  };
  const abrirEnvio = async () => {
    if (!items.some((it) => it.concepto.trim())) { setError('Agrega al menos un ítem antes de enviarla.'); return; }
    const cotId = nueva || sucio ? await guardar() : id;
    if (!cotId) return;
    const { c } = await traerFresca(cotId);
    const primero = ((c.atencion || sol?.remitente_nombre || '').trim().split(/\s+/)[0]) || '';
    const mensaje = String(cat.ajustes.mensaje_correo || '')
      .replace('Hola {nombre}', primero ? `Hola ${primero}` : 'Hola')
      .replace('{nombre}', primero)
      .replace('{consecutivo}', c.consecutivo)
      .replace('{titulo}', c.titulo ? ` (${c.titulo})` : '');
    setEnvio({
      cotId, consecutivo: c.consecutivo, para: sol?.remitente_email || '', cc: '',
      asunto: sol ? `Re: ${(sol.asunto || '').replace(/^(re|rv):\s*/i, '')}` : `Cotización ${c.consecutivo}${c.titulo ? ' · ' + c.titulo : ''}`,
      mensaje, enviando: false, error: '',
    });
  };
  const enviarAlCliente = async () => {
    const e0 = envio;
    const lista = (t) => t.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    const para = lista(e0.para);
    const malos = [...para, ...lista(e0.cc)].filter((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (!para.length) { setEnvio({ ...e0, error: 'Escribe el correo del cliente.' }); return; }
    if (malos.length) { setEnvio({ ...e0, error: 'Revisa este correo: ' + malos[0] }); return; }
    setEnvio({ ...e0, enviando: true, error: '' });
    try {
      const { c, its } = await traerFresca(e0.cotId);
      const doc = await armarPdf(c, its);
      const { data, error: fe } = await supabase.functions.invoke('enviar-cotizacion', {
        body: { cotizacion_id: e0.cotId, para, cc: lista(e0.cc), asunto: e0.asunto, mensaje: e0.mensaje, nombre_pdf: nombreArchivoPdf(c), pdf_base64: pdfBase64(doc) },
      });
      if (fe) {
        let msg = fe.message;
        try { const j = await fe.context.json(); if (j?.error) msg = j.error; } catch { /* se queda el mensaje general */ }
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);
      const { c: fresca } = await traerFresca(e0.cotId);
      setCot({ ...fresca, cliente_id: fresca.cliente_id || '' });
      setEnvio(null);
      setAviso('Enviada a ' + para.join(', ') + (sol ? ' como respuesta a su solicitud.' : '.'));
    } catch (e) {
      setEnvio({ ...e0, enviando: false, error: 'No se pudo enviar: ' + (e.message || e) });
    }
  };

  if (error && !cot) return <div className="alert" role="alert">{error}</div>;
  if (!cot || !cat) return <div className="empty">Cargando…</div>;

  return (
    <>
      <header className="page-head no-print">
        <div>
          <span className="eyebrow"><Link to="/cotizaciones">← Cotizaciones</Link></span>
          <h1>{nueva ? 'Nueva cotización' : cot.consecutivo}</h1>
          {!nueva && <p><span className={'chip est-' + cot.estado}>{ETIQUETA[cot.estado]}</span> · {fechaLarga(cot.fecha)}</p>}
        </div>
        {!nueva && <button type="button" className="btn btn-light" disabled={sucio || guardando} onClick={descargarPdf} title={sucio ? 'Guarda primero los cambios' : ''}>Descargar PDF</button>}
      </header>

      {error && <div className="alert no-print" role="alert">{error}</div>}
      {!editable && !nueva && <div className="note nueva no-print">Esta cotización ya no es borrador, por eso no se edita. Si necesitas cambiarla, vuelve a borrador.</div>}
      {aceptada && <div className="note fee no-print">Esta cotización está aceptada. Puedes corregirla y guardar: sigue aceptada. Si ya la facturaste, revisa que la factura en Siigo coincida.</div>}

      <section className="block no-print">
        <div className="grid3 cabecera-cot">
          <label className="field">Nombre de la cotización
            <input value={cot.titulo} disabled={!editable && !nueva} onChange={(e) => cambiarCot('titulo', e.target.value)} placeholder="Ej.: 5 videos Ana Alzate" />
          </label>
          {nuevoCliente === null ? (
            <label className="field">Cliente
              <select value={cot.cliente_id} disabled={!editable && !nueva} onChange={(e) => {
                if (e.target.value === '__nuevo__') { setNuevoCliente(''); return; }
                const cli = cat.clientes.find((x) => x.id === e.target.value);
                setCot((c) => ({ ...c, cliente_id: e.target.value, iva: cli?.sin_iva ? 0 : (Number(c.iva) === 0 && !cli?.sin_iva ? ivaNormal : c.iva) })); setSucio(true);
              }}>
                <option value="">— Sin cliente —</option>
                {cat.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                <option value="__nuevo__">+ Agregar cliente nuevo…</option>
              </select>
            </label>
          ) : (
            <div className="field">Cliente nuevo
              <div className="cliente-nuevo">
                <input autoFocus value={nuevoCliente} onChange={(e) => setNuevoCliente(e.target.value)} maxLength={80}
                  placeholder="Nombre del cliente" aria-label="Nombre del cliente nuevo"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarCliente(); } if (e.key === 'Escape') setNuevoCliente(null); }} />
                <button type="button" className="btn btn-dark btn-sm" onClick={agregarCliente} disabled={!nuevoCliente.trim() || guardando}>Agregar</button>
                <button type="button" className="btn btn-light btn-sm" onClick={() => setNuevoCliente(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <label className="field">Atención (opcional)
            <input value={cot.atencion || ''} disabled={!editable && !nueva} onChange={(e) => cambiarCot('atencion', e.target.value)} placeholder="Nombre de quien la pidió" />
          </label>
        </div>
      </section>

      <section className="block no-print">
        <h3>Ítems {tarifa && <small>· con los precios del <Link to={`/cotizaciones/tarifarios/${tarifa.id}`}>{tarifa.nombre}</Link></small>}</h3>
        {tarifa && (editable || nueva) && items.some((it) => it.servicio_id && cat.servicios.find((x) => x.id === it.servicio_id) && Number(it.precio) !== precioServicio(cat.servicios.find((x) => x.id === it.servicio_id))) && (
          <p className="note nueva" style={{ marginTop: 0 }}>Algunos ítems tienen un precio distinto al del tarifario de este cliente.{' '}
            <button type="button" className="btn-link" onClick={() => { setItems((arr) => arr.map((it) => { const sv = cat.servicios.find((x) => x.id === it.servicio_id); return sv ? { ...it, precio: precioServicio(sv) } : it; })); setSucio(true); }}>Usar los precios del tarifario</button>
          </p>
        )}
        <datalist id="lista-servicios">{cat.servicios.map((s) => <option key={s.id} value={s.nombre} />)}</datalist>
        <div className="tabla-wrap">
          <table className="tabla items">
            <thead><tr><th>Ítem</th><th className="num">Precio</th><th className="num">Cant.</th><th className="num">Total</th><th>Notas</th><th>Link</th><th /></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.k}>
                  <td><input list="lista-servicios" aria-label="Ítem" disabled={!editable && !nueva} value={it.concepto} onChange={(e) => elegirServicio(it.k, e.target.value)} placeholder="Escribe para buscar en tu base" /></td>
                  <td className="num"><DineroInput ariaLabel="Precio" disabled={!editable && !nueva} value={it.precio} onChange={(v) => cambiarItem(it.k, { precio: v })} /></td>
                  <td className="num"><input type="number" inputMode="decimal" min="0.5" step="0.5" aria-label="Cantidad" disabled={!editable && !nueva} value={it.cantidad} onChange={(e) => cambiarItem(it.k, { cantidad: e.target.value })} /></td>
                  <td className="num"><b>{cop((Number(it.precio) || 0) * (Number(it.cantidad) || 0))}</b></td>
                  <td><input aria-label="Notas" disabled={!editable && !nueva} value={it.notas} onChange={(e) => cambiarItem(it.k, { notas: e.target.value })} /></td>
                  <td><input aria-label="Link" disabled={!editable && !nueva} value={it.link} onChange={(e) => cambiarItem(it.k, { link: e.target.value })} /></td>
                  <td>{(editable || nueva) && items.length > 1 && <button type="button" className="icon-btn danger" aria-label="Quitar ítem" onClick={() => { setItems(items.filter((x) => x.k !== it.k)); setSucio(true); }}>×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(editable || nueva) && <button type="button" className="btn-dashed" onClick={() => setItems([...items, filaVacia()])}>+ Agregar ítem</button>}
        <small className="muted">Si lo que escribes no está en tu base, queda como ítem libre: pon tú el precio. Para agregarlo a la base, ve a Tarifas.</small>
      </section>

      <section className="block no-print">
        <div className="totales">
          <label className="check">
            <input type="checkbox" disabled={!editable && !nueva} checked={!!cot.prioridad_urgente} onChange={(e) => cambiarCot('prioridad_urgente', e.target.checked)} />
            Recargo por prioridad ({Math.round(Number(cat.ajustes.recargo_prioridad) * 100)} %)
          </label>
          <label className="check">
            <input type="checkbox" disabled={!editable && !nueva} checked={sinIva} onChange={(e) => cambiarCot('iva', e.target.checked ? 0 : ivaNormal)} />
            Sin IVA (entidad pública o exenta)
          </label>
          {cot.cliente_id && (() => {
            const cli = cat.clientes.find((x) => x.id === cot.cliente_id);
            if (!cli || !!cli.sin_iva === sinIva || (!editable && !nueva)) return null;
            return (
              <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={async () => {
                const { error: e } = await supabase.from('clientes').update({ sin_iva: sinIva }).eq('id', cli.id);
                if (e) { setError(e.message); return; }
                setCat((x) => ({ ...x, clientes: x.clientes.map((k) => (k.id === cli.id ? { ...k, sin_iva: sinIva } : k)) }));
                setAviso(sinIva ? `${cli.nombre}: sus próximas cotizaciones saldrán sin IVA.` : `${cli.nombre}: sus próximas cotizaciones llevarán IVA.`);
              }}>{sinIva ? `Recordar: ${cli.nombre} siempre sin IVA` : `Recordar: ${cli.nombre} siempre con IVA`}</button>
            );
          })()}
          <dl>
            <div><dt>Suma de ítems</dt><dd>{cop(t.base)}</dd></div>
            {recargo > 0 && <div><dt>Recargo prioridad</dt><dd>{cop(t.recargoValor)}</dd></div>}
            <div><dt>Subtotal</dt><dd>{cop(t.subtotal)}</dd></div>
            <div><dt>{sinIva ? 'IVA' : `IVA (${Math.round(ivaTasa * 100)} %)`}</dt><dd>{sinIva ? 'No aplica' : cop(t.ivaValor)}</dd></div>
            <div className="gran"><dt>Total</dt><dd>{cop(t.total)}</dd></div>
          </dl>
        </div>
        <label className="field">Notas para el cliente (opcional)
          <textarea rows={2} disabled={!editable && !nueva} value={cot.notas || ''} onChange={(e) => cambiarCot('notas', e.target.value)} />
        </label>
      </section>

      <div className="actions no-print">
        {cot.estado === 'enviada' && <button type="button" className="btn btn-light" disabled={guardando} onClick={() => pasarA('borrador', 'Volvió a borrador.')}>Volver a borrador</button>}
        {cot.estado === 'rechazada' && <button type="button" className="btn btn-light" disabled={guardando} onClick={() => pasarA('borrador', 'Volvió a borrador.')}>Volver a borrador</button>}
        {!nueva && <button type="button" className="btn btn-light" style={{ color: '#b42318' }} disabled={guardando} onClick={eliminar}>Eliminar</button>}
        <span className="grow" />
        {(editable || nueva) && <button type="button" className={'btn ' + (aceptada ? 'btn-dark' : 'btn-light')} disabled={guardando || (!sucio && !nueva)} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>}
        {(editable || nueva) && !aceptada && <button type="button" className="btn btn-dark" disabled={guardando} onClick={abrirEnvio}><span style={{ color: 'var(--lime)' }}>→</span> Aprobar y enviar al cliente</button>}
        {cot.estado === 'enviada' && <>
          <button type="button" className="btn btn-light" disabled={guardando} onClick={() => pasarA('rechazada', 'Marcada como rechazada.')}>El cliente la rechazó</button>
          <button type="button" className="btn btn-dark" disabled={guardando} onClick={() => pasarA('aceptada', 'Aceptada.')}><span style={{ color: 'var(--lime)' }}>✓</span> El cliente la aceptó</button>
        </>}
      </div>
      {nueva && <small className="muted no-print">El consecutivo se asigna al guardar.</small>}
      {editable && !nueva && !aceptada && <button type="button" className="small-link no-print" style={{ alignSelf: 'flex-start', border: 0, background: 'none', padding: 0 }} onClick={() => pasarA('enviada', 'Marcada como enviada (sin correo desde el Hub).')}>Ya la envié por otro medio: marcar como enviada sin correo</button>}

      {envio && <EnvioModal envio={envio} setEnvio={setEnvio} sol={sol} onVer={verPdf} onEnviar={enviarAlCliente} />}

      {aviso && <div className="toast no-print" role="status">{aviso}</div>}
    </>
  );
}


function EnvioModal({ envio, setEnvio, sol, onVer, onEnviar }) {
  const cambiar = (campo, valor) => setEnvio({ ...envio, [campo]: valor });
  return (
    <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Enviar cotización">
      <div className="modal">
        <div className="modal-head"><h2>Enviar {envio.consecutivo} al cliente</h2><span className="grow" />
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => !envio.enviando && setEnvio(null)}>×</button></div>
        <p className="muted" style={{ margin: 0 }}>
          {sol ? 'Le llegará como respuesta a su solicitud (mismo hilo del correo), enviada desde solicitudes@oloverstudio.com.' : 'Se envía desde solicitudes@oloverstudio.com como un correo nuevo.'}
        </p>
        <label className="field">Para<input value={envio.para} onChange={(e) => cambiar('para', e.target.value)} placeholder="correo@cliente.com" /></label>
        <label className="field">Con copia (opcional)<input value={envio.cc} onChange={(e) => cambiar('cc', e.target.value)} placeholder="Separa varios correos con coma" /></label>
        {!sol && <label className="field">Asunto<input value={envio.asunto} onChange={(e) => cambiar('asunto', e.target.value)} /></label>}
        <label className="field">Mensaje<textarea rows={8} value={envio.mensaje} onChange={(e) => cambiar('mensaje', e.target.value)} /></label>
        <div className="adjunto-pdf"><span>PDF de la cotización adjunto</span><button type="button" className="btn-mini" onClick={onVer}>Ver PDF antes de enviar</button></div>
        {envio.error && <div className="alert" role="alert">{envio.error}</div>}
        <div className="actions">
          <button type="button" className="btn btn-light" disabled={envio.enviando} onClick={() => setEnvio(null)}>Cancelar</button>
          <span className="grow" />
          <button type="button" className="btn btn-dark" disabled={envio.enviando} onClick={onEnviar}><span style={{ color: 'var(--lime)' }}>→</span> {envio.enviando ? 'Enviando…' : 'Enviar al cliente'}</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Tarifas: tu base de servicios (agregar, cambiar valor, desactivar) y ajustes
// ============================================================
export function Tarifas() {
  const [filas, setFilas] = useState(null);
  const [cambios, setCambios] = useState({});
  const [ajustes, setAjustes] = useState(null);
  const [ajustesOriginal, setAjustesOriginal] = useState(null);
  const [nuevo, setNuevo] = useState({ nombre: '', valor: '', categoria: 'diseno' });
  const [filtroCat, setFiltroCat] = useState('');
  const [buscar, setBuscar] = useState('');
  const [verInactivos, setVerInactivos] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    const [s, a] = await Promise.all([
      supabase.from('servicios').select('*').order('posicion').order('nombre'),
      supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
    ]);
    if (s.error || a.error) { setError((s.error || a.error).message); return; }
    setFilas(s.data); setAjustes(a.data); setAjustesOriginal(a.data); setCambios({});
  };
  useEffect(() => { cargar(); }, []);
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const editar = (id, parche) => setCambios((c) => ({ ...c, [id]: { ...(c[id] || {}), ...parche } }));
  const valorDe = (f, campo) => (cambios[f.id] && campo in cambios[f.id] ? cambios[f.id][campo] : f[campo]);

  const agregar = async () => {
    const nombre = nuevo.nombre.trim();
    const valor = Number(nuevo.valor);
    if (!nombre) { setError('Escribe el nombre del servicio.'); return; }
    if (!(valor >= 0) || nuevo.valor === '') { setError('Escribe el valor en pesos (solo números).'); return; }
    setError('');
    const pos = Math.max(0, ...(filas || []).map((f) => f.posicion)) + 1;
    const { error: e } = await supabase.from('servicios').insert({ nombre, valor: Math.round(valor), posicion: pos, categoria: nuevo.categoria, area: areaDeCategoria(nuevo.categoria) });
    if (e) { setError(e.code === '23505' ? 'Ya existe un servicio con ese nombre.' : e.message); return; }
    setNuevo({ nombre: '', valor: '', categoria: nuevo.categoria });
    setAviso('Servicio agregado a la base.');
    cargar();
  };

  const guardarCambios = async () => {
    setGuardando(true); setError('');
    try {
      for (const [id, p] of Object.entries(cambios)) {
        const parche = {};
        if ('nombre' in p) { if (!p.nombre.trim()) throw new Error('Un servicio quedó sin nombre.'); parche.nombre = p.nombre.trim(); }
        if ('valor' in p) parche.valor = Math.round(Number(p.valor) || 0);
        if ('activo' in p) parche.activo = p.activo;
        if ('categoria' in p) parche.categoria = p.categoria;
        const { error: e } = await supabase.from('servicios').update(parche).eq('id', id);
        if (e) throw new Error(e.code === '23505' ? 'Hay dos servicios con el mismo nombre.' : e.message);
      }
      if (JSON.stringify(ajustes) !== JSON.stringify(ajustesOriginal)) {
        const { error: e } = await supabase.from('cotizacion_ajustes').update({
          iva: Number(ajustes.iva), recargo_prioridad: Number(ajustes.recargo_prioridad), validez_dias: Number(ajustes.validez_dias),
          empresa_nombre: ajustes.empresa_nombre, empresa_nit: ajustes.empresa_nit, empresa_ciudad: ajustes.empresa_ciudad,
          empresa_telefono: ajustes.empresa_telefono, empresa_correo: ajustes.empresa_correo, empresa_web: ajustes.empresa_web,
          condiciones: ajustes.condiciones, mensaje_correo: ajustes.mensaje_correo,
        }).eq('id', 1);
        if (e) throw e;
      }
      setAviso('Tarifas guardadas. Las cotizaciones que ya hiciste no cambian.');
      await cargar();
    } catch (e) { setError(e.message || String(e)); } finally { setGuardando(false); }
  };

  const hayCambios = Object.keys(cambios).length > 0 || JSON.stringify(ajustes) !== JSON.stringify(ajustesOriginal);
  const visibles = (filas || []).filter((f) => (verInactivos || valorDe(f, 'activo')) && valorDe(f, 'nombre').toLowerCase().includes(buscar.toLowerCase()));

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow"><Link to="/cotizaciones">← Cotizaciones</Link></span>
          <h1>Tarifas</h1>
          <p>Tu base de servicios. Aquí agregas servicios nuevos y cambias valores (por ejemplo, los de 2027). Las cotizaciones ya hechas guardan el precio de ese día.</p>
        </div>
        <button type="button" className="btn btn-dark" disabled={!hayCambios || guardando} onClick={guardarCambios}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
      </header>

      {error && <div className="alert" role="alert">{error}</div>}

      <section className="block">
        <h3>Agregar un servicio</h3>
        <div className="row-agregar">
          <label className="field">Nombre<input value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Ej.: Animación 3D (minuto)" /></label>
          <label className="field">Categoría<select value={nuevo.categoria} onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })}>{CATEGORIAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Valor (sin IVA)<DineroInput value={nuevo.valor} onChange={(v) => setNuevo({ ...nuevo, valor: v })} placeholder="0" /></label>
          <button type="button" className="btn btn-dark" onClick={agregar}>Agregar</button>
        </div>
      </section>

      {ajustes && (
        <section className="block">
          <h3>Ajustes generales</h3>
          <div className="grid3">
            <label className="field">IVA (%)<input type="number" min="0" max="100" step="1" value={Math.round(ajustes.iva * 100)} onChange={(e) => setAjustes({ ...ajustes, iva: Number(e.target.value) / 100 })} /></label>
            <label className="field">Recargo por prioridad (%)<input type="number" min="0" max="100" step="1" value={Math.round(ajustes.recargo_prioridad * 100)} onChange={(e) => setAjustes({ ...ajustes, recargo_prioridad: Number(e.target.value) / 100 })} /></label>
            <label className="field">Validez (días)<input type="number" min="1" step="1" value={ajustes.validez_dias} onChange={(e) => setAjustes({ ...ajustes, validez_dias: Number(e.target.value) })} /></label>
          </div>
          <h3 style={{ marginTop: 10 }}>Datos de OLOVER que salen en el PDF</h3>
          <div className="grid3">
            {[['empresa_nombre', 'Nombre'], ['empresa_nit', 'NIT'], ['empresa_ciudad', 'Ciudad'], ['empresa_telefono', 'Teléfono'], ['empresa_correo', 'Correo'], ['empresa_web', 'Sitio web']].map(([k, l]) => (
              <label className="field" key={k}>{l}<input value={ajustes[k] || ''} onChange={(e) => setAjustes({ ...ajustes, [k]: e.target.value })} /></label>
            ))}
          </div>
          <label className="field">Condiciones (salen al final del PDF)<textarea rows={3} value={ajustes.condiciones || ''} onChange={(e) => setAjustes({ ...ajustes, condiciones: e.target.value })} /></label>
          <label className="field">Mensaje del correo (se puede editar antes de enviar)<textarea rows={6} value={ajustes.mensaje_correo || ''} onChange={(e) => setAjustes({ ...ajustes, mensaje_correo: e.target.value })} /></label>
          <small className="muted">En el mensaje se reemplazan solas estas palabras: {'{nombre}'}, {'{consecutivo}'} y {'{titulo}'}.</small>
        </section>
      )}

      <section className="block">
        <h3>Servicios {filas ? <small>· {filas.filter((f) => f.activo).length} activos</small> : null}</h3>
        <div className="row-inline">
          <input aria-label="Buscar servicio" placeholder="Buscar…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          <label className="check"><input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} /> Ver desactivados</label>
        </div>
        <div className="cat-filtros" role="group" aria-label="Categoría">
          <button type="button" className={!filtroCat ? 'on' : ''} onClick={() => setFiltroCat('')}>Todas</button>
          {CATEGORIAS.map(([k, l]) => {
            const n = visibles.filter((f) => categoriaDe({ ...f, categoria: valorDe(f, 'categoria') }) === k).length;
            return n ? <button key={k} type="button" className={filtroCat === k ? 'on' : ''} onClick={() => setFiltroCat(k)}>{l} <small>{n}</small></button> : null;
          })}
        </div>
        {filas === null && !error && <div className="empty">Cargando…</div>}
        {filas && (
          <div className="tabla-wrap">
            <table className="tabla items">
              <thead><tr><th>Servicio</th><th>Categoría</th><th className="num">Valor</th><th>Activo</th></tr></thead>
              <tbody>
                {CATEGORIAS.filter(([k]) => !filtroCat || k === filtroCat).flatMap(([cat, catLabel]) => {
                  const deCat = visibles.filter((f) => categoriaDe({ ...f, categoria: valorDe(f, 'categoria') }) === cat);
                  if (!deCat.length) return [];
                  return [
                    <tr key={'cat-' + cat} className="fila-categoria"><td colSpan={4}>{catLabel} <small>· {deCat.length}</small></td></tr>,
                    ...deCat.map((f) => (
                      <tr key={f.id} className={valorDe(f, 'activo') ? '' : 'apagada'}>
                        <td><input aria-label="Nombre" value={valorDe(f, 'nombre')} onChange={(e) => editar(f.id, { nombre: e.target.value })} /></td>
                        <td><select className="cat-select" aria-label={`Categoría de ${f.nombre}`} value={categoriaDe({ ...f, categoria: valorDe(f, 'categoria') })} onChange={(e) => editar(f.id, { categoria: e.target.value })}>{CATEGORIAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                        <td className="num"><DineroInput ariaLabel="Valor" value={valorDe(f, 'valor')} onChange={(v) => editar(f.id, { valor: v })} /></td>
                        <td><input type="checkbox" aria-label="Activo" checked={valorDe(f, 'activo')} onChange={(e) => editar(f.id, { activo: e.target.checked })} /></td>
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}
