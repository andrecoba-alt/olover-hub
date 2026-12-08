import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, hoyBogota } from '../lib/moneda.js';

const ESTADOS = [
  ['por_facturar', 'Por facturar'],
  ['facturada', 'Facturadas'],
  ['pagada', 'Pagadas'],
];
const ETIQUETA = { por_facturar: 'Por facturar', facturada: 'Facturada', pagada: 'Pagada' };

export default function Facturacion() {
  const [estado, setEstado] = useState('por_facturar');
  const [todas, setTodas] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => supabase.from('facturacion')
      .select('*, cotizaciones(id, consecutivo, titulo, subtotal, total, iva, fecha, clientes(nombre))')
      .order('created_at', { ascending: false }).limit(500)
      .then(({ data, error: e }) => { if (!vivo) return; if (e) setError(e.message); else { setError(''); setTodas(data); } });
    cargar();
    const canal = supabase.channel('hub-facturacion')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'facturacion' }, cargar).subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, []);

  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const resumen = useMemo(() => {
    const r = { por_facturar: 0, facturada: 0, pagada: 0, conteo: {} };
    (todas || []).forEach((f) => {
      const valor = Number(f.cotizaciones?.subtotal) || 0;
      if (f.estado === 'por_facturar') r.por_facturar += valor;
      if (f.estado === 'facturada') r.facturada += Number(f.valor_facturado ?? valor);
      if (f.estado === 'pagada') r.pagada += Number(f.valor_facturado ?? valor);
      r.conteo[f.estado] = (r.conteo[f.estado] || 0) + 1;
    });
    return r;
  }, [todas]);

  const filas = (todas || []).filter((f) => f.estado === estado);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Control interno · la factura legal sigue en Siigo</span>
          <h1>Facturación</h1>
          <p>Las cotizaciones aceptadas llegan aquí solas. Anota el número de factura de Siigo y, cuando te paguen, la retención y la fecha de pago.</p>
        </div>
      </header>

      <div className="resumen">
        <div className="card"><small>Por facturar (sin IVA)</small><b>{cop(resumen.por_facturar)}</b></div>
        <div className="card"><small>Facturado, sin pagar</small><b>{cop(resumen.facturada)}</b></div>
        <div className="card"><small>Pagado</small><b>{cop(resumen.pagada)}</b></div>
      </div>

      <div role="tablist" aria-label="Estado" className="seg">
        {ESTADOS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={estado === id} className={estado === id ? 'on' : ''} onClick={() => { setEstado(id); setAbierta(null); }}>
            {label}<span className={'count' + (id === 'por_facturar' && resumen.conteo[id] ? ' hot' : '')}>{resumen.conteo[id] || 0}</span>
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {todas === null && !error && <div className="empty">Cargando…</div>}
      {todas && filas.length === 0 && <div className="empty">{estado === 'por_facturar' ? 'Nada pendiente. Cuando aceptes una cotización, aparece aquí.' : 'No hay registros aquí.'}</div>}

      {filas.map((f) => (
        <Registro key={f.id} f={f} abierta={abierta === f.id} onAbrir={() => setAbierta(abierta === f.id ? null : f.id)}
          onListo={(msg) => { setAviso(msg); setAbierta(null); }} />
      ))}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

function Registro({ f, abierta, onAbrir, onListo }) {
  const c = f.cotizaciones || {};
  const [numero, setNumero] = useState(f.numero_factura || '');
  const [valor, setValor] = useState(f.valor_facturado ?? c.subtotal ?? 0);
  const [retencion, setRetencion] = useState(f.retencion || 0);
  const [fechaFactura, setFechaFactura] = useState(f.fecha_factura || hoyBogota());
  const [fechaPago, setFechaPago] = useState(f.fecha_pago || hoyBogota());
  const [notas, setNotas] = useState(f.notas || '');
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  const iva = Math.round((Number(valor) || 0) * Number(c.iva ?? 0.19));
  const aRecibir = (Number(valor) || 0) + iva - (Number(retencion) || 0);

  const guardar = async (nuevoEstado, mensaje) => {
    if ((nuevoEstado === 'facturada' || nuevoEstado === 'pagada') && !numero.trim()) { setError('Escribe el número de factura de Siigo.'); return; }
    setTrabajando(true); setError('');
    const parche = { numero_factura: numero.trim(), valor_facturado: Math.round(Number(valor) || 0), retencion: Math.round(Number(retencion) || 0), notas };
    if (nuevoEstado) parche.estado = nuevoEstado;
    if (nuevoEstado === 'facturada' || nuevoEstado === 'pagada') parche.fecha_factura = fechaFactura || null;
    if (nuevoEstado === 'pagada') parche.fecha_pago = fechaPago || null;
    if (nuevoEstado === 'por_facturar') { parche.fecha_factura = null; parche.fecha_pago = null; }
    const { error: e } = await supabase.from('facturacion').update(parche).eq('id', f.id);
    setTrabajando(false);
    if (e) { setError(e.message); return; }
    onListo(mensaje);
  };

  return (
    <article className="fact-item">
      <button type="button" className="fact-head" aria-expanded={abierta} onClick={onAbrir}>
        <span className="grow"><b>{c.consecutivo}</b> · {c.titulo || 'Sin nombre'}<small>{c.clientes?.nombre || 'Sin cliente'} · cotizada el {fechaLarga(c.fecha)}</small></span>
        <span className="num"><b>{cop(c.total)}</b><small>con IVA</small></span>
        <span className={'chip est-' + f.estado}>{ETIQUETA[f.estado]}{f.numero_factura ? ` · ${f.numero_factura}` : ''}</span>
      </button>

      {abierta && (
        <div className="fact-body">
          <div className="grid3">
            <label className="field">Número de factura (Siigo)<input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ej.: FV-1234" /></label>
            <label className="field">Valor facturado (sin IVA)<input type="number" min="0" step="1000" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
            <label className="field">Retención en la fuente<input type="number" min="0" step="1000" value={retencion} onChange={(e) => setRetencion(e.target.value)} /></label>
            <label className="field">Fecha de factura<input type="date" value={fechaFactura} onChange={(e) => setFechaFactura(e.target.value)} /></label>
            <label className="field">Fecha de pago<input type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} /></label>
          </div>
          <p className="muted">IVA {cop(iva)} · Lo que debes recibir (valor + IVA − retención): <b>{cop(aRecibir)}</b></p>
          <label className="field">Notas<textarea rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} /></label>
          {error && <div className="alert" role="alert">{error}</div>}
          <div className="actions">
            <Link className="btn btn-light" to={`/cotizaciones/${c.id}`}>Ver cotización</Link>
            <span className="grow" />
            {f.estado !== 'por_facturar' && <button type="button" className="btn btn-light" disabled={trabajando} onClick={() => guardar('por_facturar', 'Volvió a Por facturar.')}>Volver a Por facturar</button>}
            <button type="button" className="btn btn-light" disabled={trabajando} onClick={() => guardar(null, 'Cambios guardados.')}>Guardar datos</button>
            {f.estado === 'por_facturar' && <button type="button" className="btn btn-dark" disabled={trabajando} onClick={() => guardar('facturada', 'Marcada como facturada.')}>Marcar facturada</button>}
            {f.estado !== 'pagada' && f.estado !== 'por_facturar' && <button type="button" className="btn btn-dark" disabled={trabajando} onClick={() => guardar('pagada', 'Marcada como pagada.')}>Marcar pagada</button>}
          </div>
        </div>
      )}
    </article>
  );
}
