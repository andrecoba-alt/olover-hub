// Finanzas: presupuesto del año (meta de ventas, costos, utilidad) comparado con lo facturado en Siigo,
// y "La cuenta": de todo lo que hay en Bancolombia, qué es de otros y qué es realmente de la empresa. Solo administración.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, hoyBogota } from '../lib/moneda.js';
import { resumenFee } from '../lib/fees.js';
import { saldoRodaje } from '../lib/rodaje.js';
import DineroInput from '../components/DineroInput.jsx';

const GRUPOS = [
  ['ventas', 'Meta de ventas', 'ingreso'],
  ['otros_ingresos', 'Otros ingresos', 'ingreso'],
  ['produccion', 'Equipo de producción', 'costo'],
  ['equipo_admin', 'Equipo administrativo (con prestaciones)', 'costo'],
  ['administracion', 'Gastos de administración', 'costo'],
  ['financieros', 'Gastos financieros y otros', 'costo'],
];
const ES_COSTO = Object.fromEntries(GRUPOS.map(([g, , t]) => [g, t === 'costo']));
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const pct0 = (n) => `${Math.round((Number(n) || 0) * 100)} %`;
const sinIva = (f) => Number(f.subtotal ?? Math.round(Number(f.total) / 1.19)) || 0;
const ivaDe = (f) => Math.max(0, (Number(f.total) || 0) - sinIva(f));
const uid = () => crypto.randomUUID();

async function cargar() {
  const [pa, li, fa, sa, bo, pq, fc, ma] = await Promise.all([
    supabase.from('presupuesto_anual').select('*').order('anio'),
    supabase.from('presupuesto_lineas').select('*').order('orden'),
    supabase.from('siigo_facturas').select('id, nombre, fecha, total, subtotal, saldo, cliente_nombre').order('fecha', { ascending: false }).limit(3000),
    supabase.from('cuenta_saldos').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(12),
    supabase.from('cuenta_bolsillos').select('*').order('orden').order('created_at'),
    supabase.from('paquetes').select('id, nombre, creditos, precio, prepagado, estado, inicio, meses, valor_credito, rodaje_medias, rodaje_completas, rodaje_horas, rodaje_tope_meses, clientes(nombre)').eq('estado', 'activo'),
    supabase.from('fee_consumos').select('paquete_id, creditos, estado, bolsa').limit(10000),
    supabase.from('metas_anuales').select('anio, costos'),
  ]);
  const caj = await supabase.from('credito_ajustes').select('rodaje').eq('id', 1).single();
  const e = pa.error || li.error || fa.error || sa.error || bo.error;
  if (e) throw e;
  return {
    anios: pa.data, lineas: li.data, facturas: fa.data, saldos: sa.data, bolsillos: bo.data,
    fees: pq.error ? [] : pq.data, consumos: fc.error ? [] : fc.data, metasAnuales: ma.error ? [] : ma.data, tarifasRodaje: caj.data?.rodaje || null,
  };
}

// Totales de un presupuesto
function totales(lineas, rentaPct) {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, 0]));
  lineas.forEach((l) => { g[l.grupo] = (g[l.grupo] || 0) + (Number(l.valor) || 0); });
  const ventas = g.ventas;
  const ingresos = g.ventas + g.otros_ingresos;
  const equipo = g.produccion + g.equipo_admin;
  const costos = equipo + g.administracion + g.financieros;
  const uai = ingresos - costos;
  const renta = Math.max(0, uai) * rentaPct;
  return { g, ventas, ingresos, equipo, costos, uai, renta, neta: uai - renta };
}

export default function Finanzas() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'presupuesto';
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const recargar = () => cargar().then(setD).catch((e) => setError(e.message || String(e)));
  useEffect(() => { recargar(); }, []);
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Administración</span>
          <h1>Finanzas</h1>
          <p>El presupuesto del año frente a lo que se va facturando, y cuánto de la plata de la cuenta es realmente de la empresa.</p>
        </div>
      </header>
      <div role="tablist" aria-label="Sección" className="seg">
        {[['presupuesto', 'Presupuesto'], ['cuenta', 'La cuenta']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setParams({ tab: id })}>{label}</button>
        ))}
      </div>
      {error && <div className="alert" role="alert">No pude cargar Finanzas: {error}</div>}
      {!d && !error && <div className="empty">Cargando…</div>}
      {d && tab === 'presupuesto' && <Presupuesto d={d} recargar={recargar} setAviso={setAviso} setError={setError} />}
      {d && tab === 'cuenta' && <Cuenta d={d} recargar={recargar} setAviso={setAviso} setError={setError} />}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

// ---------------------------------------------------------------- Presupuesto

function Presupuesto({ d, recargar, setAviso, setError }) {
  const hoy = hoyBogota();
  const anioHoy = Number(hoy.slice(0, 4));
  const anios = d.anios.map((a) => a.anio);
  const [anio, setAnio] = useState(() => (anios.includes(anioHoy) ? anioHoy : anios.find((a) => a > anioHoy) || anios[anios.length - 1]));
  const cab = d.anios.find((a) => a.anio === anio);
  const [lineas, setLineas] = useState([]);
  const [renta, setRenta] = useState(0.35);
  const [sucio, setSucio] = useState(false);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    setLineas(d.lineas.filter((l) => l.anio === anio).map((l) => ({ ...l })));
    setRenta(Number(cab?.renta_pct ?? 0.35)); setSucio(false);
  }, [anio, d]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = useMemo(() => totales(lineas, renta), [lineas, renta]);

  // Avance real con Siigo
  const factAnio = d.facturas.filter((f) => String(f.fecha || '').slice(0, 4) === String(anio));
  const facturado = factAnio.reduce((s, f) => s + sinIva(f), 0);
  const porMes = Array.from({ length: 12 }, (_, i) => factAnio.filter((f) => Number(String(f.fecha).slice(5, 7)) === i + 1).reduce((s, f) => s + sinIva(f), 0));
  const metaMes = t.ventas / 12;
  const enCurso = anio === anioHoy;
  const futuro = anio > anioHoy;
  const mesHoy = Number(hoy.slice(5, 7));
  const diaHoy = Number(hoy.slice(8, 10));
  const fraccion = futuro ? 0 : enCurso ? ((mesHoy - 1) + diaHoy / 31) / 12 : 1;
  const deberia = t.ventas * fraccion;
  const costosCorridos = t.costos * fraccion;
  const utilReal = facturado - costosCorridos;
  const pctMeta = t.ventas > 0 ? facturado / t.ventas : 0;
  const anterior = d.facturas.filter((f) => String(f.fecha || '').slice(0, 4) === String(anio - 1)).reduce((s, f) => s + sinIva(f), 0);

  const cambiar = (id, cambio) => { setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...cambio } : l))); setSucio(true); };
  const quitar = (id) => { setLineas((ls) => ls.filter((l) => l.id !== id)); setSucio(true); };
  const agregar = (grupo) => {
    const orden = Math.max(0, ...lineas.map((l) => l.orden || 0)) + 1;
    setLineas((ls) => [...ls, { id: uid(), anio, grupo, nombre: '', valor: 0, detalle: {}, orden, nueva: true }]); setSucio(true);
  };
  const descartar = () => { setLineas(d.lineas.filter((l) => l.anio === anio).map((l) => ({ ...l }))); setRenta(Number(cab?.renta_pct ?? 0.35)); setSucio(false); };

  const guardar = async () => {
    setGuardando(true); setError('');
    try {
      const antes = new Set(d.lineas.filter((l) => l.anio === anio).map((l) => l.id));
      const ahora = new Set(lineas.map((l) => l.id));
      const borrar = [...antes].filter((id) => !ahora.has(id));
      if (borrar.length) { const r = await supabase.from('presupuesto_lineas').delete().in('id', borrar); if (r.error) throw r.error; }
      const filas = lineas.map(({ id, grupo, nombre, valor, detalle, orden }) => ({ id, anio, grupo, nombre: (nombre || '').trim() || 'Sin nombre', valor: Number(valor) || 0, detalle: detalle || {}, orden: orden || 0 }));
      if (filas.length) { const r = await supabase.from('presupuesto_lineas').upsert(filas); if (r.error) throw r.error; }
      const r2 = await supabase.from('presupuesto_anual').update({ renta_pct: renta, updated_at: new Date().toISOString() }).eq('anio', anio);
      if (r2.error) throw r2.error;
      setAviso('Presupuesto guardado.'); setSucio(false); recargar();
    } catch (e) { setError('No se pudo guardar: ' + (e.message || e)); }
    setGuardando(false);
  };

  const crearAnio = async () => {
    const nuevo = Math.max(...anios) + 1;
    const r = await supabase.from('presupuesto_anual').insert({ anio: nuevo, renta_pct: renta, notas: `Copiado del presupuesto ${anio}` });
    if (r.error) { setError(r.error.message); return; }
    const filas = lineas.map((l) => ({ anio: nuevo, grupo: l.grupo, nombre: l.nombre, valor: l.valor, detalle: l.detalle || {}, orden: l.orden }));
    const r2 = await supabase.from('presupuesto_lineas').insert(filas);
    if (r2.error) { setError(r2.error.message); return; }
    setAviso(`Presupuesto ${nuevo} creado como copia de ${anio}.`); setAnio(nuevo); recargar();
  };

  if (!cab) return <div className="empty">Aún no hay presupuesto.</div>;

  return (
    <>
      <div className="row-inline wrap" style={{ marginTop: 14, gap: 8 }}>
        <small className="muted">Año:</small>
        <select value={anio} onChange={(e) => (sucio && !window.confirm('Tienes cambios sin guardar. ¿Cambiar de año igual?') ? null : setAnio(Number(e.target.value)))} aria-label="Año del presupuesto">
          {anios.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <button type="button" className="small-link" style={{ border: 0, background: 'none' }} onClick={crearAnio}>Crear el presupuesto {Math.max(...anios) + 1} copiando este</button>
      </div>

      <div className="resumen">
        <div className="card"><small>Meta de ventas {anio} (sin IVA)</small><b>{cop(t.ventas)}</b><small>{cop(Math.round(metaMes))} al mes</small></div>
        <div className="card"><small>Costos y gastos del año</small><b>{cop(t.costos)}</b><small>Para no perder hay que vender {cop(Math.round(t.costos / 12))} al mes</small></div>
        <div className="card"><small>Utilidad antes de impuestos</small><b>{cop(t.uai)}</b><small>Margen {pct0(t.ingresos ? t.uai / t.ingresos : 0)}</small></div>
        <div className="card"><small>Utilidad neta (después de renta {pct0(renta)})</small><b style={{ color: t.neta >= 0 ? 'var(--ink)' : 'var(--danger)' }}>{cop(Math.round(t.neta))}</b><small>Renta estimada {cop(Math.round(t.renta))}</small></div>
      </div>

      <section className="block fin-avance">
        <h3>Cómo vamos · {anio} <small>· facturado en Siigo, sin IVA</small></h3>
        {futuro ? (
          <p className="muted" style={{ margin: 0 }}>El año {anio} todavía no empieza. Desde el 1 de enero, cada factura de Siigo se suma aquí y ves qué tan cerca estás de la meta. Como referencia, en {anio - 1} van facturados {cop(anterior)} sin IVA ({pct0(t.ventas ? anterior / t.ventas : 0)} de la meta de {anio}).</p>
        ) : (
          <>
            <div className="fin-meta">
              <div>
                <b>{pct0(pctMeta)}</b> de la meta del año
                <div className="fin-barra" role="img" aria-label={`${pct0(pctMeta)} de la meta`}>
                  <span style={{ width: `${Math.min(100, pctMeta * 100)}%` }} />
                  {enCurso && <i style={{ left: `${Math.min(100, fraccion * 100)}%` }} title="Donde deberías ir hoy" />}
                </div>
                <small className="muted">{cop(facturado)} de {cop(t.ventas)}{enCurso ? ` · a hoy deberías llevar ${cop(Math.round(deberia))} (${facturado >= deberia ? 'vas adelante por ' + cop(Math.round(facturado - deberia)) : 'faltan ' + cop(Math.round(deberia - facturado))})` : ''}</small>
              </div>
              <div>
                <small className="muted">Utilidad real {enCurso ? 'a hoy' : 'del año'}</small>
                <b style={{ display: 'block', fontSize: 20, color: utilReal >= 0 ? 'var(--ink)' : 'var(--danger)' }}>{cop(Math.round(utilReal))}</b>
                <small className="muted">Facturado menos los costos del presupuesto {enCurso ? 'que ya corrieron' : 'del año'} ({cop(Math.round(costosCorridos))})</small>
              </div>
            </div>
            <div className="tabla-wrap">
              <table className="tabla fin-meses">
                <thead><tr><th>Mes</th><th>Meta</th><th>Facturado</th><th>Diferencia</th><th>Acumulado</th><th>Meta acumulada</th></tr></thead>
                <tbody>
                  {porMes.map((v, i) => {
                    const acum = porMes.slice(0, i + 1).reduce((a, b) => a + b, 0);
                    const pasado = !enCurso || i + 1 <= mesHoy;
                    return (
                      <tr key={i} className={pasado ? '' : 'fin-futuro'}>
                        <td>{MESES[i]}{enCurso && i + 1 === mesHoy ? ' (este mes)' : ''}</td>
                        <td>{cop(Math.round(metaMes))}</td>
                        <td><b>{pasado ? cop(v) : '—'}</b></td>
                        <td className={pasado && v < metaMes ? 'fin-neg' : ''}>{pasado ? (v - metaMes >= 0 ? '+' : '−') + cop(Math.abs(Math.round(v - metaMes))) : ''}</td>
                        <td>{pasado ? cop(acum) : ''}</td>
                        <td>{cop(Math.round(metaMes * (i + 1)))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="block">
        <h3>Presupuesto {anio} <small>· cambia cualquier valor y la utilidad se recalcula. Los valores son del año.</small></h3>
        <div className="tabla-wrap">
          <table className="tabla items fin-tabla">
            <thead><tr><th>Concepto</th><th>Valor del año</th><th>Al mes</th><th /></tr></thead>
            <tbody>
              {GRUPOS.map(([g, label]) => {
                const ls = lineas.filter((l) => l.grupo === g).sort((a, b) => (a.orden || 0) - (b.orden || 0));
                if (!ls.length && (g === 'otros_ingresos' || g === 'financieros')) {
                  return (
                    <tr key={g} className="fin-grupo-vacio"><td colSpan={4}><button type="button" className="btn-dashed" onClick={() => agregar(g)}>+ {label}</button></td></tr>
                  );
                }
                return [
                  <tr key={g} className="fin-grupo"><td>{label}</td><td>{cop(t.g[g])}</td><td>{cop(Math.round(t.g[g] / 12))}</td><td /></tr>,
                  ...ls.map((l) => (
                    <tr key={l.id}>
                      <td><input aria-label="Concepto" value={l.nombre} placeholder="Ej.: Arriendo oficina" onChange={(e) => cambiar(l.id, { nombre: e.target.value })} style={{ width: '100%' }} /></td>
                      <td><DineroInput ariaLabel={`Valor del año de ${l.nombre}`} value={l.valor} onChange={(v) => cambiar(l.id, { valor: v === '' ? 0 : v })} /></td>
                      <td className="muted">
                        <DineroInput ariaLabel={`Valor al mes de ${l.nombre}`} value={Math.round((Number(l.valor) || 0) / 12)} onChange={(v) => cambiar(l.id, { valor: (Number(v) || 0) * 12 })} />
                      </td>
                      <td><button type="button" className="icon-btn" aria-label={`Quitar ${l.nombre}`} onClick={() => quitar(l.id)}>×</button></td>
                    </tr>
                  )),
                  <tr key={g + '-mas'} className="fin-mas"><td colSpan={4}><button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => agregar(g)}>+ Agregar a {label.toLowerCase()}</button></td></tr>,
                ];
              })}
              <tr className="fin-total"><td>Total costos y gastos</td><td>{cop(t.costos)}</td><td>{cop(Math.round(t.costos / 12))}</td><td /></tr>
              <tr className="fin-total"><td>Utilidad antes de impuestos</td><td>{cop(t.uai)}</td><td>{cop(Math.round(t.uai / 12))}</td><td /></tr>
              <tr><td>Renta <input aria-label="Porcentaje de renta" type="number" min="0" max="50" step="1" value={Math.round(renta * 100)} onChange={(e) => { setRenta((Number(e.target.value) || 0) / 100); setSucio(true); }} className="fin-pct" /> %</td><td>{cop(Math.round(t.renta))}</td><td>{cop(Math.round(t.renta / 12))}</td><td /></tr>
              <tr className="fin-total fin-neta"><td>Utilidad neta</td><td>{cop(Math.round(t.neta))}</td><td>{cop(Math.round(t.neta / 12))}</td><td /></tr>
            </tbody>
          </table>
        </div>
        {cab.notas && <p className="muted" style={{ margin: 0, fontSize: 12 }}>{cab.notas}</p>}
      </section>

      {sucio && (
        <div className="barra-guardar">
          <b>Cambios sin guardar</b>
          <button type="button" className="btn btn-light" onClick={descartar}>Descartar</button>
          <button type="button" className="btn btn-dark" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar presupuesto'}</button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- La cuenta (bolsillos)

function Cuenta({ d, recargar, setAviso, setError }) {
  const hoy = hoyBogota();
  const anioHoy = Number(hoy.slice(0, 4));
  const mesClave = hoy.slice(0, 7) + '-01';
  const saldo = d.saldos[0];
  const [nuevoSaldo, setNuevoSaldo] = useState('');
  const [nota, setNota] = useState('');
  const [editando, setEditando] = useState(null); // id del bolsillo que se ajusta
  const [valorTmp, setValorTmp] = useState('');

  // Presupuesto de referencia para el mes: el del año en curso o, si no hay, el más cercano
  const anioRef = d.anios.some((a) => a.anio === anioHoy) ? anioHoy : (d.anios.find((a) => a.anio > anioHoy)?.anio || d.anios[d.anios.length - 1]?.anio);
  const cabRef = d.anios.find((a) => a.anio === anioRef);
  const tRef = totales(d.lineas.filter((l) => l.anio === anioRef), Number(cabRef?.renta_pct ?? 0.35));
  const rentaPct = Number(cabRef?.renta_pct ?? 0.35);

  // Utilidad del año en curso para la provisión de renta
  const factAnio = d.facturas.filter((f) => String(f.fecha || '').slice(0, 4) === String(anioHoy));
  const facturadoAnio = factAnio.reduce((s, f) => s + sinIva(f), 0);
  const fraccion = ((Number(hoy.slice(5, 7)) - 1) + Number(hoy.slice(8, 10)) / 31) / 12;
  const costosAnio = Number(d.metasAnuales.find((m) => Number(m.anio) === anioHoy)?.costos) || (anioRef === anioHoy ? tRef.costos : 0) || tRef.costos;
  const costosCorridos = costosAnio * fraccion;
  const utilAnio = Math.max(0, facturadoAnio - costosCorridos);

  const fees = d.fees.map((p) => ({ p, r: resumenFee(p, d.consumos) }));
  const auto = (b) => {
    switch (b.clave) {
      case 'iva': {
        const desde = b.desde || `${anioHoy}-01-01`;
        const fs = d.facturas.filter((f) => String(f.fecha || '') >= desde);
        return { valor: fs.reduce((s, f) => s + ivaDe(f), 0), como: `IVA de ${fs.length} facturas emitidas desde el ${fechaLarga(desde)}.` };
      }
      case 'renta':
        return { valor: Math.round(utilAnio * rentaPct), como: `${pct0(rentaPct)} de la utilidad que va del año: facturado ${anioHoy} ${cop(facturadoAnio)} menos costos corridos ${cop(Math.round(costosCorridos))}.` };
      case 'nomina': {
        const pagado = String(b.pagado_mes || '').slice(0, 10) === mesClave;
        return { valor: pagado ? 0 : Math.round(tRef.equipo / 12), como: pagado ? 'Ya se pagó este mes.' : `Equipo de producción + administrativo del presupuesto ${anioRef} ÷ 12.`, pagable: true, pagado };
      }
      case 'gastos': {
        const pagado = String(b.pagado_mes || '').slice(0, 10) === mesClave;
        return { valor: pagado ? 0 : Math.round((tRef.g.administracion + tRef.g.financieros) / 12), como: pagado ? 'Ya se pagaron este mes.' : `Gastos de administración y financieros del presupuesto ${anioRef} ÷ 12.`, pagable: true, pagado };
      }
      case 'prepagados': {
        const rod = d.fees.map((p) => saldoRodaje(p, d.consumos, d.tarifasRodaje, hoy)).filter(Boolean);
        const pendRod = rod.reduce((s, x) => s + Math.max(0, x.causadoValor - x.usadoValor), 0);
        return { valor: Math.round(fees.reduce((s, x) => s + x.r.prepagadoPendiente, 0) + pendRod), como: fees.length ? `${fees.length} fee${fees.length === 1 ? '' : 's'} activo${fees.length === 1 ? '' : 's'}: lo pagado que aún no se ha entregado${pendRod > 0 ? `, incluidos ${cop(Math.round(pendRod))} de rodajes cobrados y aún no grabados` : ''}. Se libera al descontar créditos o registrar rodajes en Fees.` : 'No hay fees activos todavía.' };
      }
      default:
        return null;
    }
  };
  const filas = d.bolsillos.map((b) => {
    const a = auto(b);
    const manual = b.valor !== null && b.valor !== undefined;
    return { b, a, valor: manual ? Number(b.valor) : (a ? a.valor : 0), manual };
  });
  const apartado = filas.reduce((s, f) => s + f.valor, 0);
  const saldoNum = Number(saldo?.saldo) || 0;
  const libre = saldoNum - apartado;

  const guardarSaldo = async () => {
    if (nuevoSaldo === '') return;
    const r = await supabase.from('cuenta_saldos').insert({ saldo: nuevoSaldo, nota: nota.trim(), fecha: hoy });
    if (r.error) { setError(r.error.message); return; }
    setNuevoSaldo(''); setNota(''); setAviso('Saldo actualizado.'); recargar();
  };
  const actualizar = async (id, cambio, msg) => {
    const r = await supabase.from('cuenta_bolsillos').update(cambio).eq('id', id);
    if (r.error) { setError(r.error.message); return; }
    if (msg) setAviso(msg);
    setEditando(null); recargar();
  };
  const agregarBolsillo = async () => {
    const nombre = window.prompt('Nombre del bolsillo (ej.: Bolsa UGC SURA, Reserva para equipos)');
    if (!nombre || !nombre.trim()) return;
    const r = await supabase.from('cuenta_bolsillos').insert({ nombre: nombre.trim(), valor: 0, orden: 50 + d.bolsillos.length });
    if (r.error) { setError(r.error.message); return; }
    recargar();
  };
  const borrarBolsillo = async (b) => {
    if (!window.confirm(`¿Quitar el bolsillo "${b.nombre}"?`)) return;
    const r = await supabase.from('cuenta_bolsillos').delete().eq('id', b.id);
    if (r.error) { setError(r.error.message); return; }
    recargar();
  };

  const COLORES = ['#3d7bd9', '#20294a', '#badb1c', '#f2b705', '#e0763a', '#8a62d6', '#2aa198', '#c2410c'];

  return (
    <>
      <div className="resumen">
        <div className="card">
          <small>Saldo en Bancolombia</small>
          <b>{saldo ? cop(saldoNum) : '—'}</b>
          <small>{saldo ? `Registrado el ${fechaLarga(saldo.fecha)}${saldo.nota ? ' · ' + saldo.nota : ''}` : 'Escribe el saldo de hoy para empezar.'}</small>
        </div>
        <div className="card">
          <small>Apartado (no se puede tocar)</small>
          <b>{cop(apartado)}</b>
          <small>{saldoNum ? `${pct0(apartado / saldoNum)} de la cuenta` : 'Suma de los bolsillos'}</small>
        </div>
        <div className={'card fin-libre' + (saldo && libre < 0 ? ' neg' : '')}>
          <small>Realmente de la empresa</small>
          <b style={{ color: libre >= 0 ? 'var(--ink)' : 'var(--danger)' }}>{saldo ? cop(libre) : '—'}</b>
          <small>{saldo ? (libre >= 0 ? 'Lo que queda después de apartar todo' : 'Falta plata para cubrir lo apartado') : 'Se calcula con el saldo'}</small>
        </div>
      </div>

      {saldo && saldoNum > 0 && (
        <div className="fin-reparto" role="img" aria-label="Reparto del saldo de la cuenta">
          {filas.filter((f) => f.valor > 0).map((f, i) => (
            <span key={f.b.id} title={`${f.b.nombre}: ${cop(f.valor)}`} style={{ width: `${Math.max(0, (f.valor / Math.max(saldoNum, apartado)) * 100)}%`, background: COLORES[i % COLORES.length] }} />
          ))}
          {libre > 0 && <span title={`Realmente de la empresa: ${cop(libre)}`} className="fin-reparto-libre" style={{ width: `${(libre / saldoNum) * 100}%` }} />}
        </div>
      )}

      <section className="block">
        <h3>Actualizar el saldo <small>· el que ves hoy en la app de Bancolombia</small></h3>
        <div className="row-inline wrap" style={{ gap: 8 }}>
          <label className="field" style={{ minWidth: 200 }}>Saldo de hoy<DineroInput ariaLabel="Saldo de hoy" value={nuevoSaldo} onChange={setNuevoSaldo} placeholder="Ej.: 180.000.000" /></label>
          <label className="field" style={{ flex: 1, minWidth: 200 }}>Nota (opcional)<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: después del pago de SURA" /></label>
          <button type="button" className="btn btn-dark" style={{ alignSelf: 'flex-end' }} disabled={nuevoSaldo === ''} onClick={guardarSaldo}>Guardar saldo</button>
        </div>
      </section>

      <section className="block">
        <h3>Bolsillos <small>· lo que está en la cuenta pero no es utilidad. Los automáticos se calculan solos; puedes ajustarlos.</small></h3>
        <div className="fin-bolsillos">
          {filas.map((f, i) => (
            <div key={f.b.id} className="fin-bolsillo">
              <span className="fin-dot" style={{ background: COLORES[i % COLORES.length] }} />
              <div className="fin-bolsillo-txt">
                <b>{f.b.nombre}</b>
                <small className="muted">{f.manual ? (f.a ? `Ajustado a mano (automático: ${cop(f.a.valor)}).` : f.b.nota) : f.a?.como}</small>
                {f.b.clave === 'iva' && (
                  <label className="fin-mini">Contar IVA desde
                    <input type="date" value={f.b.desde || ''} onChange={(e) => actualizar(f.b.id, { desde: e.target.value || null }, 'Periodo de IVA actualizado.')} />
                  </label>
                )}
                {f.a?.pagable && (
                  <label className="fin-mini">
                    <input type="checkbox" checked={!!f.a.pagado} onChange={(e) => actualizar(f.b.id, { pagado_mes: e.target.checked ? mesClave : null })} /> Ya se pagó este mes
                  </label>
                )}
              </div>
              <div className="fin-bolsillo-valor">
                {editando === f.b.id ? (
                  <div className="row-inline" style={{ gap: 6 }}>
                    <DineroInput ariaLabel={`Valor de ${f.b.nombre}`} value={valorTmp} onChange={setValorTmp} />
                    <button type="button" className="btn btn-dark btn-sm" onClick={() => actualizar(f.b.id, { valor: valorTmp === '' ? 0 : valorTmp }, 'Bolsillo actualizado.')}>Listo</button>
                  </div>
                ) : (
                  <>
                    <b>{cop(f.valor)}</b>
                    <div className="row-inline" style={{ gap: 10, justifyContent: 'flex-end' }}>
                      <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => { setValorTmp(f.valor); setEditando(f.b.id); }}>{f.a ? 'Ajustar' : 'Cambiar'}</button>
                      {f.a && f.manual && <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => actualizar(f.b.id, { valor: null }, 'Vuelve a calcularse solo.')}>Automático</button>}
                      {!f.b.clave && <button type="button" className="small-link" style={{ border: 0, background: 'none', padding: 0, color: 'var(--danger)' }} onClick={() => borrarBolsillo(f.b)}>Quitar</button>}
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn-dashed" onClick={agregarBolsillo}>+ Agregar bolsillo</button>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          Nómina y gastos salen del presupuesto {anioRef}. La renta es una provisión aproximada; tu contadora tiene la cifra exacta. Los prepagados se liberan solos cuando descuentas créditos en Fees.
        </p>
      </section>

      {d.saldos.length > 1 && (
        <section className="block">
          <h3>Saldos anteriores</h3>
          <div className="tabla-wrap">
            <table className="tabla">
              <thead><tr><th>Fecha</th><th>Saldo</th><th>Nota</th></tr></thead>
              <tbody>{d.saldos.map((s) => <tr key={s.id}><td>{fechaLarga(s.fecha)}</td><td>{cop(s.saldo)}</td><td className="muted">{s.nota}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
