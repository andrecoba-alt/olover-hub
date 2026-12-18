// Tarifarios: el estándar (la base de Tarifas) y uno por cliente con los servicios que más usa
// y precios propios por servicio (por ejemplo, por los reprocesos que ya se conocen de ese cliente).
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, miles } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';
import { CATEGORIAS, categoriaDe } from '../lib/categorias.js';

const redondear = (n) => Math.round((Number(n) || 0) / 1000) * 1000;
const pctTxt = (x) => `${x > 0 ? '+' : ''}${Math.round(x * 1000) / 10} %`;

async function descargarPdf({ titulo, cliente, notas, filas }) {
  const [{ generarTarifarioPdf }, { cargarLogo, cargarMarca }, aj] = await Promise.all([
    import('../lib/tarifarioPdf.js'), import('../lib/cotizacionPdf.js'),
    supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
  ]);
  const [logo, marca] = await Promise.all([cargarLogo().catch(() => null), cargarMarca().catch(() => null)]);
  const { doc, nombre } = generarTarifarioPdf({ titulo, cliente, notas, filas, categorias: CATEGORIAS, ajustes: aj.data || {}, logo, marca });
  doc.save(nombre);
}

/** Precios de un tarifario de cliente: servicio_id → { precio, nota } (precio vacío = estándar). */
export async function cargarTarifarioCliente(clienteId) {
  if (!clienteId) return null;
  const { data: t } = await supabase.from('tarifarios').select('id, nombre').eq('cliente_id', clienteId).eq('activo', true).order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!t) return null;
  const { data: its } = await supabase.from('tarifario_items').select('servicio_id, precio, nota').eq('tarifario_id', t.id);
  return { ...t, items: Object.fromEntries((its || []).map((i) => [i.servicio_id, i])) };
}

export default function Tarifarios() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [conds, setConds] = useState(null); // { texto, original, recargo }
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    supabase.from('cotizacion_ajustes').select('condiciones_tarifario, recargo_prioridad').eq('id', 1).single().then(({ data }) => {
      if (data) setConds({ texto: data.condiciones_tarifario || '', original: data.condiciones_tarifario || '', recargo: Math.round(Number(data.recargo_prioridad) * 100) });
    });
  }, []);
  useEffect(() => { if (!aviso) return undefined; const x = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(x); }, [aviso]);
  const guardarConds = async () => {
    const { error: e } = await supabase.from('cotizacion_ajustes').update({ condiciones_tarifario: conds.texto.trim() }).eq('id', 1);
    if (e) { setError(e.message); return; }
    setConds((c) => ({ ...c, texto: c.texto.trim(), original: c.texto.trim() })); setAviso('Condiciones guardadas.');
  };
  useEffect(() => {
    (async () => {
      const [t, s, c] = await Promise.all([
        supabase.from('tarifarios').select('*, tarifario_items(count)').order('updated_at', { ascending: false }),
        supabase.from('servicios').select('id, nombre, valor, categoria, descripcion').eq('activo', true).order('posicion').order('nombre'),
        supabase.from('clientes').select('id, nombre'),
      ]);
      if (t.error || s.error || c.error) { setError((t.error || s.error || c.error).message); return; }
      setDatos({ tarifarios: t.data, servicios: s.data, clientes: c.data });
    })();
  }, []);
  const cli = (id) => datos?.clientes.find((c) => c.id === id)?.nombre || 'Sin cliente';
  const pdfEstandar = () => descargarPdf({
    titulo: 'Tarifario estándar', cliente: '', notas: '',
    filas: datos.servicios.filter((s) => Number(s.valor) > 0).map((s) => ({ categoria: categoriaDe(s), nombre: s.nombre, descripcion: s.descripcion || '', nota: '', precio: Number(s.valor) })),
  });

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow"><Link to="/cotizaciones">← Cotizaciones</Link></span>
          <h1>Tarifarios</h1>
          <p>El tarifario estándar sale de tus Tarifas. Para cada cliente puedes armar el suyo con los servicios que más usa y cambiar el precio de cualquier servicio. Al cotizar para ese cliente, se usan sus precios.</p>
        </div>
        <Link className="btn btn-dark" to="/cotizaciones/tarifarios/nuevo"><span style={{ color: 'var(--lime)' }}>+</span> Tarifario para un cliente</Link>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {!datos && !error && <div className="empty">Cargando…</div>}
      {datos && (
        <>
          <section className="block tarifario-estandar">
            <div>
              <h3>Tarifario estándar</h3>
              <p className="muted" style={{ margin: 0 }}>{datos.servicios.length} servicios activos. Es la base de todos los tarifarios: si un cliente no tiene precio propio en un servicio, se usa este.</p>
            </div>
            <div className="row-inline wrap">
              <Link className="btn btn-light" to="/cotizaciones/tarifas">Editar tarifas estándar</Link>
              <button type="button" className="btn btn-light" onClick={pdfEstandar}>Descargar PDF</button>
            </div>
          </section>
          {conds && (
            <section className="block">
              <h3>Condiciones de todos los tarifarios <small>· salen en el PDF, una por línea</small></h3>
              <textarea rows={6} aria-label="Condiciones de los tarifarios" value={conds.texto} onChange={(e) => setConds((c) => ({ ...c, texto: e.target.value }))} style={{ width: '100%' }} />
              <div className="row-inline wrap" style={{ marginTop: 8 }}>
                <small className="muted" style={{ flex: 1 }}>Escribe {'{recargo}'} donde quieras que aparezca el recargo por prioridad (hoy {conds.recargo} %; se cambia en Tarifas › Ajustes generales). Cada tarifario puede tener además sus propias notas.</small>
                <button type="button" className="btn btn-dark btn-sm" disabled={conds.texto.trim() === conds.original.trim()} onClick={guardarConds}>Guardar condiciones</button>
              </div>
            </section>
          )}
          <section className="block">
            <h3>Tarifarios por cliente</h3>
            {!datos.tarifarios.length && <p className="muted">Aún no hay tarifarios de clientes. Crea el primero con el botón de arriba.</p>}
            {datos.tarifarios.length > 0 && (
              <div className="tabla-wrap">
                <table className="tabla">
                  <thead><tr><th>Tarifario</th><th>Cliente</th><th className="num">Servicios</th><th>Actualizado</th></tr></thead>
                  <tbody>
                    {datos.tarifarios.map((t) => (
                      <tr key={t.id} className={t.activo ? '' : 'apagada'}>
                        <td><Link to={`/cotizaciones/tarifarios/${t.id}`}><b>{t.nombre}</b></Link></td>
                        <td>{cli(t.cliente_id)}</td>
                        <td className="num">{t.tarifario_items?.[0]?.count ?? 0}</td>
                        <td>{fechaLarga(String(t.updated_at).slice(0, 10))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

export function TarifarioEditor() {
  const { id } = useParams();
  const nuevo = id === 'nuevo';
  const navigate = useNavigate();
  const [cat, setCat] = useState(null);
  const [t, setT] = useState({ nombre: '', cliente_id: '', notas: '', activo: true });
  const [items, setItems] = useState([]); // [{ servicio_id, precio: '' | number, nota }]
  const [usos, setUsos] = useState([]); // [{ servicio_id, veces }]
  const [buscar, setBuscar] = useState('');
  const [pct, setPct] = useState('');
  const [sucio, setSucio] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    (async () => {
      const [s, c] = await Promise.all([
        supabase.from('servicios').select('id, nombre, valor, categoria, descripcion, activo').order('posicion').order('nombre'),
        supabase.from('clientes').select('id, nombre').order('nombre'),
      ]);
      if (s.error || c.error) { setError((s.error || c.error).message); return; }
      setCat({ servicios: s.data, clientes: c.data });
      if (!nuevo) {
        const [{ data, error: e }, { data: its }] = await Promise.all([
          supabase.from('tarifarios').select('*').eq('id', id).single(),
          supabase.from('tarifario_items').select('*').eq('tarifario_id', id).order('posicion'),
        ]);
        if (e) { setError(e.message); return; }
        setT({ ...data, cliente_id: data.cliente_id || '' });
        setItems((its || []).map((i) => ({ servicio_id: i.servicio_id, precio: i.precio ?? '', nota: i.nota || '' })));
      }
    })();
  }, [id]);
  useEffect(() => { if (!aviso) return undefined; const x = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(x); }, [aviso]);

  // Servicios que más pide este cliente (según sus cotizaciones)
  useEffect(() => {
    if (!t.cliente_id) { setUsos([]); return; }
    (async () => {
      const { data } = await supabase.from('cotizacion_items').select('servicio_id, cotizaciones!inner(cliente_id)').eq('cotizaciones.cliente_id', t.cliente_id).not('servicio_id', 'is', null);
      const n = {};
      (data || []).forEach((r) => { n[r.servicio_id] = (n[r.servicio_id] || 0) + 1; });
      setUsos(Object.entries(n).map(([servicio_id, veces]) => ({ servicio_id, veces })).sort((a, b) => b.veces - a.veces));
    })();
  }, [t.cliente_id]);

  const S = useMemo(() => Object.fromEntries((cat?.servicios || []).map((s) => [s.id, s])), [cat]);
  const cambiar = (parche) => { setT((x) => ({ ...x, ...parche })); setSucio(true); };
  const cambiarItem = (sid, parche) => { setItems((arr) => arr.map((i) => (i.servicio_id === sid ? { ...i, ...parche } : i))); setSucio(true); };
  const agregar = (sids) => {
    const ya = new Set(items.map((i) => i.servicio_id));
    const nuevos = sids.filter((sid) => !ya.has(sid) && S[sid]).map((sid) => ({ servicio_id: sid, precio: '', nota: '' }));
    if (!nuevos.length) return;
    setItems((arr) => [...arr, ...nuevos]); setSucio(true);
  };
  const quitar = (sid) => { setItems((arr) => arr.filter((i) => i.servicio_id !== sid)); setSucio(true); };
  // Mover un servicio dentro de su categoría (arrastrando la fila o con las flechas). Ese orden es el del PDF.
  const [arrastrando, setArrastrando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const mover = (sid, destinoSid, despues = false) => {
    if (!destinoSid || sid === destinoSid) return;
    setItems((arr) => {
      const it = arr.find((i) => i.servicio_id === sid); if (!it) return arr;
      const resto = arr.filter((i) => i.servicio_id !== sid);
      let k = resto.findIndex((i) => i.servicio_id === destinoSid); if (k < 0) return arr;
      if (despues) k += 1;
      return [...resto.slice(0, k), it, ...resto.slice(k)];
    });
    setSucio(true);
  };
  const vecino = (sid, paso) => {
    const c = categoriaDe(S[sid] || {});
    const deCat = items.filter((i) => categoriaDe(S[i.servicio_id] || {}) === c);
    const k = deCat.findIndex((i) => i.servicio_id === sid);
    return deCat[k + paso]?.servicio_id;
  };
  const estandar = (sid) => Number(S[sid]?.valor) || 0;
  const precioDe = (i) => (i.precio === '' || i.precio === null || i.precio === undefined ? estandar(i.servicio_id) : Number(i.precio));
  const aplicarPct = () => {
    const p = Number(String(pct).replace(',', '.'));
    if (!Number.isFinite(p) || p === 0) { setError('Escribe un porcentaje, por ejemplo 10 o -5.'); return; }
    setError('');
    setItems((arr) => arr.map((i) => ({ ...i, precio: redondear(estandar(i.servicio_id) * (1 + p / 100)) })));
    setSucio(true); setAviso(`Precios ajustados ${p > 0 ? '+' : ''}${p} % sobre el estándar. Puedes cambiar cualquiera a mano.`);
  };
  const volverEstandar = () => { setItems((arr) => arr.map((i) => ({ ...i, precio: '' }))); setSucio(true); };

  const masUsados = usos.filter((u) => S[u.servicio_id]?.activo && !items.some((i) => i.servicio_id === u.servicio_id)).slice(0, 12);
  const nombreCliente = cat?.clientes.find((c) => c.id === t.cliente_id)?.nombre || '';
  const catalogo = (cat?.servicios || []).filter((s) => s.activo && Number(s.valor) > 0 && !items.some((i) => i.servicio_id === s.id) && s.nombre.toLowerCase().includes(buscar.toLowerCase()));

  const guardar = async () => {
    const nombre = t.nombre.trim() || (nombreCliente ? `Tarifario ${nombreCliente}` : '');
    if (!nombre) { setError('Ponle un nombre al tarifario o elige el cliente.'); return; }
    setGuardando(true); setError('');
    try {
      const campos = { nombre, cliente_id: t.cliente_id || null, notas: t.notas || '', activo: t.activo !== false };
      let tid = id;
      if (nuevo) {
        const r = await supabase.from('tarifarios').insert(campos).select('id').single();
        if (r.error) throw r.error; tid = r.data.id;
      } else {
        const r = await supabase.from('tarifarios').update(campos).eq('id', id);
        if (r.error) throw r.error;
        const d = await supabase.from('tarifario_items').delete().eq('tarifario_id', id);
        if (d.error) throw d.error;
      }
      if (items.length) {
        const r = await supabase.from('tarifario_items').insert(items.map((i, k) => ({
          tarifario_id: tid, servicio_id: i.servicio_id, posicion: k, nota: (i.nota || '').trim(),
          precio: i.precio === '' || i.precio === null || Number(i.precio) === estandar(i.servicio_id) ? null : Math.round(Number(i.precio)),
        })));
        if (r.error) throw r.error;
      }
      setSucio(false); setAviso('Tarifario guardado.');
      if (nuevo) navigate(`/cotizaciones/tarifarios/${tid}`, { replace: true });
      else setT((x) => ({ ...x, nombre }));
    } catch (e) { setError(e.message || String(e)); } finally { setGuardando(false); }
  };
  const borrar = async () => {
    if (nuevo) { navigate('/cotizaciones/tarifarios'); return; }
    if (!window.confirm('¿Borrar este tarifario? Las cotizaciones ya hechas no cambian.')) return;
    const { error: e } = await supabase.from('tarifarios').delete().eq('id', id);
    if (e) { setError(e.message); return; }
    navigate('/cotizaciones/tarifarios');
  };
  const pdf = () => descargarPdf({
    titulo: t.nombre, cliente: nombreCliente || t.nombre, notas: t.notas,
    filas: items.map((i) => ({ categoria: categoriaDe(S[i.servicio_id] || {}), nombre: S[i.servicio_id]?.nombre || '', descripcion: S[i.servicio_id]?.descripcion || '', nota: i.nota, precio: precioDe(i) })),
  });

  if (!cat) return error ? <div className="alert" role="alert">{error}</div> : <div className="empty">Cargando…</div>;
  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow"><Link to="/cotizaciones/tarifarios">← Tarifarios</Link></span>
          <h1>{nuevo ? 'Nuevo tarifario' : t.nombre}</h1>
          <p>Elige los servicios que este cliente más usa. Si dejas el precio vacío, sigue el estándar; si escribes uno, queda fijo para este cliente.</p>
        </div>
        <div className="row-inline wrap">
          <button type="button" className="btn btn-light" onClick={pdf} disabled={!items.length || sucio} title={sucio ? 'Guarda primero' : ''}>Descargar PDF</button>
          <button type="button" className="btn btn-dark" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}

      <section className="block">
        <div className="grid3">
          <label className="field">Cliente
            <select value={t.cliente_id} onChange={(e) => { const c = cat.clientes.find((x) => x.id === e.target.value); cambiar({ cliente_id: e.target.value, ...(!t.nombre.trim() && c ? { nombre: `Tarifario ${c.nombre}` } : {}) }); }}>
              <option value="">Elige el cliente…</option>
              {cat.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          <label className="field">Nombre<input value={t.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} placeholder="Ej.: Tarifario Seguros SURA 2027" /></label>
          <label className="field">Estado
            <select value={t.activo === false ? 'no' : 'si'} onChange={(e) => cambiar({ activo: e.target.value === 'si' })}>
              <option value="si">Activo (se usa al cotizar)</option>
              <option value="no">Inactivo</option>
            </select>
          </label>
        </div>
        <label className="field">Notas para el cliente (salen en el PDF)<textarea rows={2} value={t.notas} onChange={(e) => cambiar({ notas: e.target.value })} placeholder="Ej.: Incluye 2 rondas de ajustes por pieza. Ajustes adicionales se cobran aparte." /></label>
      </section>

      <section className="block">
        <h3>Servicios de este tarifario <small>· {items.length} · arrastra las filas (o usa las flechas) para cambiar el orden en el PDF</small></h3>
        {items.length > 0 && (
          <>
            <div className="row-inline wrap" style={{ marginBottom: 10 }}>
              <span className="muted">Ajustar todos sobre el estándar:</span>
              <input type="number" step="1" aria-label="Porcentaje de ajuste" style={{ width: 80 }} value={pct} onChange={(e) => setPct(e.target.value)} placeholder="+10" />
              <span className="muted">%</span>
              <button type="button" className="btn btn-light btn-sm" onClick={aplicarPct}>Aplicar</button>
              <button type="button" className="btn btn-light btn-sm" onClick={volverEstandar}>Volver todos al estándar</button>
            </div>
            <div className="tabla-wrap">
              <table className="tabla items">
                <thead><tr><th>Servicio</th><th className="num">Estándar</th><th className="num">Para este cliente</th><th className="num">Diferencia</th><th>Nota (sale en el PDF)</th><th /></tr></thead>
                <tbody>
                  {CATEGORIAS.flatMap(([k, l]) => {
                    const deCat = items.filter((i) => categoriaDe(S[i.servicio_id] || {}) === k);
                    if (!deCat.length) return [];
                    return [
                      <tr key={'c-' + k} className="fila-categoria"><td colSpan={6}>{l}</td></tr>,
                      ...deCat.map((i) => {
                        const est = estandar(i.servicio_id); const pr = precioDe(i); const dif = est > 0 ? pr / est - 1 : 0;
                        return (
                          <tr key={i.servicio_id} draggable className={'fila-mov' + (arrastrando === i.servicio_id ? ' arrastrando' : '') + (sobre === i.servicio_id && arrastrando !== i.servicio_id ? ' sobre' : '')}
                            onDragStart={(e) => { setArrastrando(i.servicio_id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', i.servicio_id); }}
                            onDragOver={(e) => { if (arrastrando && categoriaDe(S[arrastrando] || {}) === k) { e.preventDefault(); setSobre(i.servicio_id); } }}
                            onDragLeave={() => setSobre((x) => (x === i.servicio_id ? null : x))}
                            onDrop={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); mover(arrastrando, i.servicio_id, e.clientY > r.top + r.height / 2); setArrastrando(null); setSobre(null); }}
                            onDragEnd={() => { setArrastrando(null); setSobre(null); }}>
                            <td><span className="asa" aria-hidden="true" title="Arrastra para cambiar el orden">⋮⋮</span>
                              <span className="flechas">
                                <button type="button" className="icon-btn" aria-label={`Subir ${S[i.servicio_id]?.nombre}`} disabled={!vecino(i.servicio_id, -1)} onClick={() => mover(i.servicio_id, vecino(i.servicio_id, -1))}>↑</button>
                                <button type="button" className="icon-btn" aria-label={`Bajar ${S[i.servicio_id]?.nombre}`} disabled={!vecino(i.servicio_id, 1)} onClick={() => mover(i.servicio_id, vecino(i.servicio_id, 1), true)}>↓</button>
                              </span>
                              <b>{S[i.servicio_id]?.nombre || 'Servicio eliminado'}</b>{S[i.servicio_id] && !S[i.servicio_id].activo && <small className="muted"> · desactivado en Tarifas</small>}</td>
                            <td className="num muted">{cop(est)}</td>
                            <td className="num"><DineroInput ariaLabel={`Precio de ${S[i.servicio_id]?.nombre}`} value={i.precio} placeholder={miles(est)} onChange={(v) => cambiarItem(i.servicio_id, { precio: v })} /></td>
                            <td className={'num ' + (Math.abs(dif) < 0.0005 ? 'muted' : dif > 0 ? 'dif-sube' : 'dif-baja')}>{Math.abs(dif) < 0.0005 ? 'Estándar' : pctTxt(dif)}</td>
                            <td><input aria-label="Nota" value={i.nota} onChange={(e) => cambiarItem(i.servicio_id, { nota: e.target.value })} placeholder="Ej.: incluye 3 rondas de ajustes" /></td>
                            <td><button type="button" className="icon-btn danger" aria-label="Quitar" onClick={() => quitar(i.servicio_id)}>×</button></td>
                          </tr>
                        );
                      }),
                    ];
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        {!items.length && <p className="muted">Agrega servicios desde abajo: los más usados por el cliente o del catálogo estándar.</p>}
      </section>

      {masUsados.length > 0 && (
        <section className="block">
          <h3>Lo que más pide {nombreCliente} <small>· según sus cotizaciones</small></h3>
          <div className="equivalencias">
            {masUsados.map((u) => (
              <button type="button" key={u.servicio_id} className="chip-add" onClick={() => agregar([u.servicio_id])}>+ {S[u.servicio_id].nombre} <small>{u.veces} {u.veces === 1 ? 'vez' : 'veces'}</small></button>
            ))}
          </div>
          <button type="button" className="btn btn-light btn-sm" style={{ marginTop: 10 }} onClick={() => agregar(masUsados.map((u) => u.servicio_id))}>Agregar todos los más usados</button>
        </section>
      )}

      <section className="block">
        <h3>Agregar del tarifario estándar</h3>
        <input aria-label="Buscar servicio" placeholder="Buscar…" value={buscar} onChange={(e) => setBuscar(e.target.value)} style={{ marginBottom: 10 }} />
        {CATEGORIAS.map(([k, l]) => {
          const deCat = catalogo.filter((s) => categoriaDe(s) === k);
          if (!deCat.length) return null;
          return (
            <div key={k} className="catalogo-cat">
              <div className="row-inline"><b>{l}</b><button type="button" className="btn-link" onClick={() => agregar(deCat.map((s) => s.id))}>Agregar toda la categoría</button></div>
              <div className="equivalencias">
                {deCat.map((s) => <button type="button" key={s.id} className="chip-add" onClick={() => agregar([s.id])}>+ {s.nombre} <small>{cop(s.valor)}</small></button>)}
              </div>
            </div>
          );
        })}
      </section>

      <div className="actions">
        <button type="button" className="btn btn-light" onClick={borrar}>{nuevo ? 'Cancelar' : 'Borrar tarifario'}</button>
      </div>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}
