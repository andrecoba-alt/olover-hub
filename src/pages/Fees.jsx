// Fees: planes de créditos activos. Cada pieza que se pide se reserva y, al entregarla, se descuenta.
// Las piezas llegan solas desde el cronograma (o se agregan aquí). El cliente lo ve por un enlace privado.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, hoyBogota } from '../lib/moneda.js';
import { finVigencia, num1, nuevoToken, resumenFee } from '../lib/fees.js';
import { saldoRodaje } from '../lib/rodaje.js';

function Barra({ r }) {
  const tot = Math.max(r.creditos, r.descontados + r.reservados) || 1;
  return (
    <div className="fee-barra" role="img" aria-label={`${num1(r.descontados)} descontados, ${num1(r.reservados)} reservados de ${num1(r.creditos)}`}>
      <span className="fee-desc" style={{ width: `${(r.descontados / tot) * 100}%` }} />
      <span className="fee-res" style={{ width: `${(r.reservados / tot) * 100}%` }} />
    </div>
  );
}

export default function Fees() {
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [activar, setActivar] = useState('');
  const cargar = async () => {
    const [p, c] = await Promise.all([
      supabase.from('paquetes').select('*, clientes(nombre)').order('created_at', { ascending: false }),
      supabase.from('fee_consumos').select('paquete_id, creditos, estado').limit(10000),
    ]);
    if (p.error || c.error) { setError((p.error || c.error).message); return; }
    setD({ paquetes: p.data, consumos: c.data });
  };
  useEffect(() => { cargar(); }, []);

  const activarPlan = async () => {
    if (!activar) return;
    const pq = d.paquetes.find((x) => x.id === activar);
    const r = await supabase.from('paquetes').update({ estado: 'activo', inicio: pq.inicio || hoyBogota() }).eq('id', activar);
    if (r.error) { setError(r.error.message); return; }
    navigate(`/fees/${activar}`);
  };

  const activos = d ? d.paquetes.filter((p) => p.estado === 'activo') : [];
  const terminados = d ? d.paquetes.filter((p) => p.estado === 'terminado') : [];
  const borradores = d ? d.paquetes.filter((p) => p.estado === 'borrador') : [];

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Clientes</span>
          <h1>Fees</h1>
          <p>Planes de créditos que los clientes ya compraron. Cada pieza reserva créditos cuando se agenda y los descuenta cuando se entrega.</p>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {!d && !error && <div className="empty">Cargando…</div>}
      {d && (
        <>
          {!activos.length && <div className="empty">Aún no hay fees activos. Elige abajo el plan de créditos que el cliente aceptó para empezar a descontar.</div>}
          <div className="fee-lista">
            {activos.map((p) => {
              const r = resumenFee(p, d.consumos);
              const fin = finVigencia(p.inicio, p.meses);
              return (
                <Link key={p.id} to={`/fees/${p.id}`} className="fee-card">
                  <small className="muted">{p.clientes?.nombre || 'Sin cliente'}</small>
                  <b>{p.nombre}</b>
                  <Barra r={r} />
                  <div className="fee-nums">
                    <span><b>{num1(r.disponibles)}</b> disponibles</span>
                    <span>{num1(r.descontados)} usados · {num1(r.reservados)} reservados · de {num1(r.creditos)}</span>
                  </div>
                  <small className="muted">{fin ? `Vigente hasta el ${fechaLarga(fin)}` : 'Sin fecha de inicio'}{p.enlace_activo ? ' · el cliente tiene enlace' : ''}</small>
                </Link>
              );
            })}
          </div>

          <section className="block" style={{ marginTop: 22 }}>
            <h3>Activar un plan como fee <small>· cuando el cliente acepta una propuesta de créditos</small></h3>
            {borradores.length ? (
              <div className="row-inline wrap" style={{ gap: 8 }}>
                <select value={activar} onChange={(e) => setActivar(e.target.value)} aria-label="Plan para activar" style={{ minWidth: 280 }}>
                  <option value="">— Elige el plan —</option>
                  {borradores.map((p) => <option key={p.id} value={p.id}>{p.clientes?.nombre || 'Sin cliente'} · {p.nombre} ({num1(p.creditos)} créditos)</option>)}
                </select>
                <button type="button" className="btn btn-dark" disabled={!activar} onClick={activarPlan}>Activar</button>
              </div>
            ) : <p className="muted" style={{ margin: 0 }}>No hay planes en borrador. Créalos en <Link to="/creditos">Créditos</Link>.</p>}
          </section>

          {terminados.length > 0 && (
            <section className="block" style={{ marginTop: 18 }}>
              <h3>Terminados</h3>
              <ul className="fee-terminados">{terminados.map((p) => <li key={p.id}><Link to={`/fees/${p.id}`}>{p.clientes?.nombre} · {p.nombre}</Link></li>)}</ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

const VACIO = { descripcion: '', servicio: '', cantidad: '', creditos: '', estado: 'descontado', fecha: '', entregable: '' };

export function FeeDetalle() {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [items, setItems] = useState([]);
  const [consumos, setConsumos] = useState([]);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nuevo, setNuevo] = useState(null);
  const [tarifas, setTarifas] = useState(null);

  const cargar = async () => {
    supabase.from('credito_ajustes').select('rodaje').eq('id', 1).single().then(({ data }) => setTarifas(data?.rodaje || null));
    const [a, b, c] = await Promise.all([
      supabase.from('paquetes').select('*, clientes(nombre)').eq('id', id).single(),
      supabase.from('paquete_items').select('*').eq('paquete_id', id).order('posicion'),
      supabase.from('fee_consumos').select('*').eq('paquete_id', id).order('fecha', { ascending: false }).order('created_at', { ascending: false }),
    ]);
    if (a.error) { setError('No encontré este fee.'); return; }
    setP(a.data); setItems(b.data || []); setConsumos(c.data || []);
  };
  useEffect(() => { cargar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  if (error && !p) return <div className="empty">{error}</div>;
  if (!p) return <div className="empty">Cargando…</div>;
  const r = resumenFee(p, consumos);
  const rod = saldoRodaje(p, consumos, tarifas, hoyBogota());
  const consumosCr = consumos.filter((c) => c.bolsa !== 'rodaje');
  const consumosRod = consumos.filter((c) => c.bolsa === 'rodaje');
  const fin = finVigencia(p.inicio, p.meses);
  const enlace = p.token ? `${window.location.origin}/fee/${p.token}` : '';

  const actualizar = async (cambio, msg) => {
    const res = await supabase.from('paquetes').update(cambio).eq('id', id);
    if (res.error) { setError(res.error.message); return; }
    if (msg) setAviso(msg);
    cargar();
  };
  const activarEnlace = async () => actualizar({ token: p.token || nuevoToken(), enlace_activo: true }, 'Enlace activado. Cópialo y compártelo con el cliente.');
  const copiar = async () => { try { await navigator.clipboard.writeText(enlace); setAviso('Enlace copiado.'); } catch { window.prompt('Copia el enlace:', enlace); } };

  const creditosDe = (servicio, cantidad) => {
    const it = items.find((x) => x.concepto === servicio);
    return it && Number(cantidad) > 0 ? Math.round(Number(cantidad) * Number(it.creditos_unidad) * 10) / 10 : '';
  };
  const guardarNuevo = async () => {
    const cr = Number(nuevo.creditos);
    if (!nuevo.descripcion.trim() || !(cr > 0)) { setError('Escribe qué pieza es y cuántos créditos consume.'); return; }
    const res = await supabase.from('fee_consumos').insert({
      paquete_id: id, descripcion: nuevo.descripcion.trim(), servicio: nuevo.servicio, cantidad: Number(nuevo.cantidad) || null,
      creditos: cr, estado: nuevo.estado, fecha: nuevo.fecha || hoyBogota(), entregable: nuevo.entregable.trim(),
    });
    if (res.error) { setError(res.error.message); return; }
    setNuevo(null); setError(''); setAviso('Pieza agregada.'); cargar();
  };
  const cambiarConsumo = async (c, cambio) => {
    const res = await supabase.from('fee_consumos').update({ ...cambio, updated_at: new Date().toISOString() }).eq('id', c.id);
    if (res.error) { setError(res.error.message); return; }
    cargar();
  };
  const agregarRodaje = async (tipo) => {
    const desc = window.prompt('¿Qué se grabó? (ej.: testimoniales sede norte)', '');
    if (desc === null) return;
    let cantidad = 1; let cr = 0; let serv = '';
    if (tipo === 'media') { cr = rod.cr.media; serv = 'Media jornada (4 h)'; }
    if (tipo === 'completa') { cr = rod.cr.completa; serv = 'Jornada completa (8 h)'; }
    if (tipo === 'horas') {
      const n = Number(String(window.prompt('¿Cuántas horas sueltas?', '1') || '').replace(',', '.'));
      if (!(n > 0)) return;
      cantidad = n; cr = rod.cr.hora * n; serv = `Horas sueltas × ${num1(n)}`;
    }
    const res = await supabase.from('fee_consumos').insert({ paquete_id: id, bolsa: 'rodaje', descripcion: desc.trim() || serv, servicio: serv, cantidad, creditos: Math.round(cr * 10) / 10, estado: 'descontado', fecha: hoyBogota() });
    if (res.error) { setError(res.error.message); return; }
    setAviso('Rodaje registrado.'); cargar();
  };
  const borrarConsumo = async (c) => {
    if (!window.confirm(`¿Quitar "${c.descripcion}" del fee? Sus créditos vuelven a quedar disponibles.`)) return;
    const res = await supabase.from('fee_consumos').delete().eq('id', c.id);
    if (res.error) { setError(res.error.message); return; }
    cargar();
  };

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow"><Link to="/fees">← Fees</Link></span>
          <h1>{p.clientes?.nombre || 'Sin cliente'} · {p.nombre}</h1>
          <p>{p.inicio ? `Del ${fechaLarga(p.inicio)} al ${fechaLarga(fin)}` : 'Sin fecha de inicio'} · {num1(r.creditos)} créditos · {cop(r.precio)} sin IVA · cada crédito vale {cop(Math.round(r.valorCredito))}</p>
        </div>
        <div className="row-inline wrap">
          <Link className="btn btn-light" to={`/creditos/${p.id}`}>Ver el plan</Link>
          {p.estado === 'activo'
            ? <button type="button" className="btn btn-light" onClick={() => window.confirm('¿Marcar este fee como terminado?') && actualizar({ estado: 'terminado' }, 'Fee terminado.')}>Terminar fee</button>
            : <button type="button" className="btn btn-light" onClick={() => actualizar({ estado: 'activo' }, 'Fee activo de nuevo.')}>Reactivar</button>}
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="resumen">
        <div className="card"><small>Disponibles</small><b>{num1(r.disponibles)}</b><small>de {num1(r.creditos)} créditos comprados</small></div>
        <div className="card"><small>Usados (entregados)</small><b>{num1(r.descontados)}</b><small>Equivalen a {cop(Math.round(r.ganado))} que ya son de la empresa</small></div>
        <div className="card"><small>Reservados (en producción)</small><b>{num1(r.reservados)}</b><small>Se descuentan cuando se entrega la pieza</small></div>
        <div className="card"><small>Prepagado sin ejecutar</small><b>{cop(Math.round(r.prepagadoPendiente))}</b><small>{p.prepagado === false ? 'Este fee no se pagó por adelantado' : 'Plata del cliente que aún no se puede tocar'}</small></div>
      </div>
      <Barra r={r} />
      <div className="fee-leyenda"><span><i className="fee-desc" /> Usados</span><span><i className="fee-res" /> Reservados</span><span><i /> Disponibles</span></div>

      <section className="block" style={{ marginTop: 18 }}>
        <div className="row-inline wrap" style={{ justifyContent: 'space-between' }}>
          <h3>Piezas del fee <small>· las del cronograma llegan solas</small></h3>
          {!nuevo && <button type="button" className="btn btn-light" onClick={() => setNuevo({ ...VACIO, servicio: items[0]?.concepto || '', fecha: hoyBogota() })}>+ Agregar pieza a mano</button>}
        </div>
        {nuevo && (
          <div className="fee-nuevo">
            <label className="field" style={{ gridColumn: '1 / -1' }}>Pieza<input autoFocus value={nuevo.descripcion} onChange={(e) => setNuevo({ ...nuevo, descripcion: e.target.value })} placeholder="Ej.: Video testimonial Dr. Pérez" /></label>
            <label className="field">Servicio
              <select value={nuevo.servicio} onChange={(e) => setNuevo({ ...nuevo, servicio: e.target.value, creditos: creditosDe(e.target.value, nuevo.cantidad) || nuevo.creditos })}>
                <option value="">— Otro —</option>
                {items.map((it) => <option key={it.id} value={it.concepto}>{it.concepto} ({num1(it.creditos_unidad)} cr.)</option>)}
              </select>
            </label>
            <label className="field">Cantidad<input type="number" min="0" step="any" value={nuevo.cantidad} onChange={(e) => setNuevo({ ...nuevo, cantidad: e.target.value, creditos: creditosDe(nuevo.servicio, e.target.value) || nuevo.creditos })} placeholder="Ej.: 3 (minutos)" /></label>
            <label className="field">Créditos<input type="number" min="0" step="any" value={nuevo.creditos} onChange={(e) => setNuevo({ ...nuevo, creditos: e.target.value })} /></label>
            <label className="field">Estado
              <select value={nuevo.estado} onChange={(e) => setNuevo({ ...nuevo, estado: e.target.value })}>
                <option value="reservado">Reservado (en producción)</option>
                <option value="descontado">Entregado (se descuenta)</option>
              </select>
            </label>
            <label className="field">Fecha<input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} /></label>
            <label className="field">Link del entregable (opcional)<input value={nuevo.entregable} onChange={(e) => setNuevo({ ...nuevo, entregable: e.target.value })} placeholder="https://…" /></label>
            <div className="row-inline" style={{ gridColumn: '1 / -1', gap: 8 }}>
              <button type="button" className="btn btn-dark" onClick={guardarNuevo}>Agregar</button>
              <button type="button" className="btn btn-light" onClick={() => { setNuevo(null); setError(''); }}>Cancelar</button>
            </div>
          </div>
        )}
        {consumosCr.length ? (
          <div className="tabla-wrap">
            <table className="tabla">
              <thead><tr><th>Fecha</th><th>Pieza</th><th>Servicio</th><th>Créditos</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {consumosCr.map((c) => (
                  <tr key={c.id}>
                    <td>{fechaLarga(c.fecha)}</td>
                    <td>{c.descripcion}{c.tarea_id && <span className="fee-tag">cronograma</span>}{c.entregable && /^https?:/i.test(c.entregable) && <> · <a href={c.entregable} target="_blank" rel="noreferrer">ver</a></>}</td>
                    <td className="muted">{c.servicio}{c.cantidad ? ` × ${num1(c.cantidad)}` : ''}</td>
                    <td><b>{num1(c.creditos)}</b></td>
                    <td>
                      {c.tarea_id
                        ? <span className={'fee-estado ' + c.estado}>{c.estado === 'descontado' ? 'Entregado' : 'Reservado'}</span>
                        : (
                          <select aria-label={`Estado de ${c.descripcion}`} value={c.estado} onChange={(e) => cambiarConsumo(c, { estado: e.target.value })}>
                            <option value="reservado">Reservado</option>
                            <option value="descontado">Entregado</option>
                          </select>
                        )}
                    </td>
                    <td>{!c.tarea_id && <button type="button" className="icon-btn" aria-label={`Quitar ${c.descripcion}`} onClick={() => borrarConsumo(c)}>×</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : !nuevo && <div className="empty">Todavía no hay piezas. En el cronograma, al crear una tarea de este cliente, elige este fee y los créditos que consume.</div>}
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>Las piezas del cronograma se reservan al agendarlas y se descuentan solas cuando la tarea pasa a Terminada. Para cambiarlas, edita la tarea en el cronograma.</p>
      </section>

      {rod && (
        <section className="block" style={{ marginTop: 18 }}>
          <h3>Bolsa de rodaje <small>· aparte de los créditos · lo no grabado pasa al mes siguiente</small></h3>
          <div className="resumen">
            <div className="card"><small>Saldo disponible hoy</small><b style={{ color: rod.saldoCr < 0 ? 'var(--danger)' : 'var(--ink)' }}>{num1(rod.saldoCr)} cr.</b><small>≈ {num1(rod.saldoCr / rod.cr.media)} medias jornadas · {rod.mesesCorridos} de {rod.meses} meses causados</small></div>
            <div className="card"><small>Grabado</small><b>{num1(rod.usadosCr)} cr.</b><small>{cop(Math.round(rod.usadoValor))} de {cop(rod.valor)}</small></div>
            <div className="card"><small>Queda del año</small><b>{num1(rod.restanteCr)} cr.</b><small>{rod.horas} h en la bolsa · cuota {cop(Math.round(rod.cuota))}/mes</small></div>
          </div>
          {rod.pasaTope && <p className="note nueva" style={{ margin: 0 }}>El saldo pasa del tope de {p.rodaje_tope_meses} meses acumulables: conviene agendar rodajes con el cliente.</p>}
          {rod.saldoCr < 0 && <p className="note nueva" style={{ margin: 0 }}>Se ha grabado más de lo causado a la fecha: van adelantados.</p>}
          <div className="row-inline wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn-dark" onClick={() => agregarRodaje('media')}>+ Media jornada ({num1(rod.cr.media)} cr.)</button>
            <button type="button" className="btn btn-light" onClick={() => agregarRodaje('completa')}>+ Jornada completa ({num1(rod.cr.completa)} cr.)</button>
            <button type="button" className="btn btn-light" onClick={() => agregarRodaje('horas')}>+ Horas sueltas ({num1(rod.cr.hora)} cr. c/u)</button>
          </div>
          {consumosRod.length > 0 && (
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Fecha</th><th>Rodaje</th><th>Modalidad</th><th>Créditos</th><th /></tr></thead>
                <tbody>{consumosRod.map((c) => (
                  <tr key={c.id}><td>{fechaLarga(c.fecha)}</td><td>{c.descripcion}</td><td className="muted">{c.servicio}</td><td><b>{num1(c.creditos)}</b></td>
                    <td><button type="button" className="icon-btn" aria-label={`Quitar ${c.descripcion}`} onClick={() => borrarConsumo(c)}>×</button></td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Las horas sueltas consumen más créditos que una media jornada planeada ({num1(rod.cr.hora * 4)} contra {num1(rod.cr.media)} por 4 horas).</p>
        </section>
      )}

      <section className="block" style={{ marginTop: 18 }}>
        <h3>Enlace para el cliente <small>· sin cuenta ni contraseña: solo ve este fee</small></h3>
        {p.enlace_activo && p.token ? (
          <>
            <div className="row-inline wrap" style={{ gap: 8 }}>
              <input readOnly value={enlace} aria-label="Enlace del cliente" style={{ flex: 1, minWidth: 260 }} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-dark" onClick={copiar}>Copiar enlace</button>
              <a className="btn btn-light" href={enlace} target="_blank" rel="noreferrer">Ver como el cliente</a>
            </div>
            <div className="row-inline wrap" style={{ gap: 14 }}>
              <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => window.confirm('El enlace anterior dejará de funcionar. ¿Crear uno nuevo?') && actualizar({ token: nuevoToken(), enlace_activo: true }, 'Enlace nuevo creado. El anterior ya no funciona.')}>Cambiar el enlace</button>
              <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0, color: 'var(--danger)' }} onClick={() => actualizar({ enlace_activo: false }, 'Enlace desactivado.')}>Desactivar enlace</button>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>Cualquiera que tenga el enlace puede ver este fee (no puede cambiar nada). Si se comparte con quien no debía, cámbialo.</p>
          </>
        ) : (
          <button type="button" className="btn btn-dark" style={{ alignSelf: 'flex-start' }} onClick={activarEnlace}>Crear enlace para el cliente</button>
        )}
        <label className="fin-mini" style={{ marginTop: 6 }}>
          <input type="checkbox" checked={p.prepagado !== false} onChange={(e) => actualizar({ prepagado: e.target.checked })} /> El cliente pagó este fee por adelantado (cuenta como prepagado en Finanzas)
        </label>
      </section>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

// ---------------------------------------------------------------- Vista pública del cliente

export function FeePublico() {
  const { token } = useParams();
  const [d, setD] = useState(undefined);
  useEffect(() => {
    supabase.rpc('fee_publico', { p_token: token }).then(({ data, error }) => setD(error ? null : data));
  }, [token]);

  if (d === undefined) return <div className="pub"><div className="empty">Cargando…</div></div>;
  if (!d) return <div className="pub"><div className="empty">Este enlace no está disponible. Pídele uno nuevo a OLOVER Studio.</div></div>;
  const todos = (d.consumos || []).map((c) => ({ ...c, paquete_id: 'x' }));
  const r = resumenFee({ id: 'x', creditos: d.creditos, precio: 0 }, todos);
  const rod = saldoRodaje({ id: 'x', inicio: d.inicio, meses: d.meses, valor_credito: d.valor_credito, rodaje_medias: d.rodaje_medias, rodaje_completas: d.rodaje_completas, rodaje_horas: d.rodaje_horas, rodaje_tope_meses: d.rodaje_tope_meses }, todos, d.rodaje_tarifas, hoyBogota());
  const piezasPub = (d.consumos || []).filter((c) => c.bolsa !== 'rodaje');
  const rodajesPub = (d.consumos || []).filter((c) => c.bolsa === 'rodaje');
  const fin = finVigencia(d.inicio, d.meses);

  return (
    <div className="pub">
      <header className="pub-head">
        <img src="/logo-olover.png" alt="OLOVER Studio" height="28" />
        <small>Ideas en movimiento</small>
      </header>
      <h1>{d.cliente}</h1>
      <p className="muted" style={{ marginTop: 0 }}>{d.nombre}{d.inicio ? ` · vigente del ${fechaLarga(d.inicio)} al ${fechaLarga(fin)}` : ''}</p>

      <div className="pub-coin">
        <img src="/olocoin.png" alt="" width="64" />
        <div><small>Créditos disponibles</small><b>{num1(r.disponibles)}</b><small>de {num1(r.creditos)} créditos de tu plan</small></div>
      </div>
      <Barra r={r} />
      <div className="fee-leyenda"><span><i className="fee-desc" /> Usados {num1(r.descontados)}</span><span><i className="fee-res" /> En producción {num1(r.reservados)}</span><span><i /> Disponibles {num1(r.disponibles)}</span></div>

      <h2>Piezas</h2>
      {piezasPub.length ? (
        <div className="tabla-wrap">
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Pieza</th><th>Créditos</th><th>Estado</th></tr></thead>
            <tbody>
              {piezasPub.map((c, i) => (
                <tr key={i}>
                  <td>{fechaLarga(c.fecha)}</td>
                  <td>{c.descripcion}{c.entregable && /^https?:/i.test(c.entregable) && <> · <a href={c.entregable} target="_blank" rel="noreferrer">ver entrega</a></>}<br /><small className="muted">{c.servicio}{c.cantidad ? ` × ${num1(c.cantidad)}` : ''}</small></td>
                  <td><b>{num1(c.creditos)}</b></td>
                  <td><span className={'fee-estado ' + c.estado}>{c.estado === 'descontado' ? 'Entregado' : 'En producción'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="empty">Aún no hay piezas en tu plan.</div>}

      {rod && (
        <>
          <h2>Bolsa de rodaje</h2>
          <div className="pub-coin" style={{ marginTop: 0 }}>
            <div><small>Disponible para grabar hoy</small><b>{num1(Math.max(0, rod.saldoCr))}</b><small>créditos de rodaje ≈ {num1(Math.max(0, rod.saldoCr) / rod.cr.media)} medias jornadas · lo no grabado pasa al mes siguiente</small></div>
          </div>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Media jornada (4 h): {num1(rod.cr.media)} créditos · jornada completa (8 h): {num1(rod.cr.completa)} · hora suelta: {num1(rod.cr.hora)}. Planear en medias jornadas rinde más.</p>
          {rodajesPub.length > 0 && (
            <div className="tabla-wrap">
              <table className="tabla">
                <thead><tr><th>Fecha</th><th>Rodaje</th><th>Créditos</th></tr></thead>
                <tbody>{rodajesPub.map((c, i) => <tr key={i}><td>{fechaLarga(c.fecha)}</td><td>{c.descripcion}<br /><small className="muted">{c.servicio}</small></td><td><b>{num1(c.creditos)}</b></td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}

      {(d.servicios || []).length > 0 && (
        <>
          <h2>Cuántos créditos usa cada servicio</h2>
          <div className="tabla-wrap">
            <table className="tabla">
              <tbody>{d.servicios.map((s, i) => <tr key={i}><td>{s.concepto}{s.descripcion && <><br /><small className="muted">{s.descripcion}</small></>}</td><td><b>{num1(s.creditos)}</b> créditos</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted pub-pie">Los créditos se reservan cuando la pieza entra a producción y se descuentan cuando se entrega. ¿Dudas? Escríbenos a solicitudes@oloverstudio.com</p>
    </div>
  );
}
