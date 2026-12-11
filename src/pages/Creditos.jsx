// Créditos: paquetes prepagados por cliente, equivalencia de cada servicio en créditos
// y capacidad del equipo (hasta dónde vender, cuándo contratar). Solo administración.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, hoyBogota, miles } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';

export const AREAS = {
  diseno: { label: 'Diseño', agenda: 'disenadores' },
  animacion: { label: 'Animación', agenda: 'animadores' },
  audiovisual: { label: 'Audiovisual', agenda: 'proveedores' },
  externo: { label: 'Externo (no usa horas del equipo)', agenda: null },
};
const AREAS_EQUIPO = ['diseno', 'animacion', 'audiovisual'];
const ESTADOS = [['borrador', 'Borrador'], ['activo', 'Activo'], ['terminado', 'Terminado']];
const ETIQUETA = Object.fromEntries(ESTADOS);
const SEMANAS = 4; // ritmo del cronograma: últimas 4 semanas

const num1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const pct = (n) => `${Math.round((Number(n) || 0) * 100)} %`;

// Créditos de un servicio: el que pusiste a mano o, si está vacío, su valor ÷ valor del crédito.
export const creditosDe = (s, valorCredito) => {
  if (s.creditos !== null && s.creditos !== undefined && s.creditos !== '') return Number(s.creditos);
  return Number(s.valor) > 0 ? Math.max(1, Math.round(Number(s.valor) / Number(valorCredito || 1))) : 0;
};

// ---- Datos compartidos ------------------------------------------------------------------

async function cargarDatos() {
  const desde = new Date(Date.now() - SEMANAS * 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const [a, s, c, p, it, pe, ho] = await Promise.all([
    supabase.from('credito_ajustes').select('*').eq('id', 1).single(),
    supabase.from('servicios').select('*').order('posicion').order('nombre'),
    supabase.from('clientes').select('id, nombre').eq('activo', true).order('posicion'),
    supabase.from('paquetes').select('*, clientes(nombre)').order('created_at', { ascending: false }),
    supabase.from('paquete_items').select('paquete_id, cantidad, horas_unidad, area'),
    supabase.from('personas').select('id, nombre, agenda_id').eq('activo', true),
    supabase.from('horarios').select('persona_id, horas, fecha, tareas!inner(eliminada_at)').gte('fecha', desde).lte('fecha', hoyBogota()).is('tareas.eliminada_at', null).limit(10000),
  ]);
  const e = a.error || s.error || c.error || p.error || it.error || pe.error || ho.error;
  if (e) throw e;
  return { ajustes: a.data, servicios: s.data, clientes: c.data, paquetes: p.data, items: it.data, personas: pe.data, horarios: ho.data };
}

// Capacidad por área: horas al mes disponibles, ya agendadas (ritmo actual) y comprometidas en paquetes activos.
function calcularCapacidad(d, extra = {}, excluirPaquete = null) {
  const factorMes = 30.4 / (SEMANAS * 7);
  const activos = new Set(d.paquetes.filter((p) => p.estado === 'activo' && p.id !== excluirPaquete).map((p) => p.id));
  const mesesDe = Object.fromEntries(d.paquetes.map((p) => [p.id, p.meses || 12]));
  const agendaDe = Object.fromEntries(d.personas.map((p) => [p.id, p.agenda_id]));
  const out = {};
  AREAS_EQUIPO.forEach((area) => {
    const agenda = AREAS[area].agenda;
    const personas = d.personas.filter((p) => p.agenda_id === agenda).length;
    const capacidad = personas * Number(d.ajustes.horas_mes_persona);
    const agendado = d.horarios.filter((h) => agendaDe[h.persona_id] === agenda).reduce((t, h) => t + Number(h.horas), 0) * factorMes;
    const paquetes = d.items.filter((i) => activos.has(i.paquete_id) && i.area === area)
      .reduce((t, i) => t + (Number(i.cantidad) * Number(i.horas_unidad)) / mesesDe[i.paquete_id], 0);
    const nuevo = extra[area] || 0;
    const usado = agendado + paquetes + nuevo;
    const ratio = d.servicios.filter((s) => s.activo && s.en_paquetes && s.area === area && Number(s.horas) > 0);
    const credPorHora = ratio.length ? ratio.reduce((t, s) => t + creditosDe(s, d.ajustes.valor_credito), 0) / ratio.reduce((t, s) => t + Number(s.horas), 0) : 0;
    const libre = Math.max(0, capacidad - usado);
    out[area] = {
      personas, capacidad, agendado, paquetes, nuevo, usado, libre,
      ocupacion: capacidad ? usado / capacidad : (usado > 0 ? 9.99 : 0),
      creditosLibres: Math.floor(libre * credPorHora),
      faltan: Math.max(0, usado - capacidad * Number(d.ajustes.alerta_capacidad)),
    };
  });
  return out;
}

function Barra({ ocupacion, alerta }) {
  const nivel = ocupacion > 1 ? 'alta' : ocupacion >= alerta ? 'media' : 'baja';
  return (
    <span className="cap-barra" role="img" aria-label={`${pct(ocupacion)} ocupado`}>
      <span className={nivel} style={{ width: `${Math.min(100, ocupacion * 100)}%` }} />
      <i style={{ left: `${Math.min(100, alerta * 100)}%` }} />
    </span>
  );
}

// ---- Página principal --------------------------------------------------------------------

export default function Creditos() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'paquetes';
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const recargar = () => cargarDatos().then(setD).catch((e) => setError(e.message || String(e)));
  useEffect(() => { recargar(); }, []);

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Clientes</span>
          <h1>Créditos</h1>
          <p>Vende paquetes de créditos que el cliente va descontando. Cada servicio vale unos créditos y consume horas del equipo, así sabes hasta dónde ofrecer.</p>
        </div>
        {tab === 'paquetes' && <Link className="btn btn-dark" to="/creditos/nuevo"><span style={{ color: 'var(--lime)' }}>+</span> Nuevo paquete</Link>}
      </header>
      <div role="tablist" aria-label="Sección" className="seg">
        {[['paquetes', 'Paquetes'], ['tarifas', 'Tarifas en créditos'], ['capacidad', 'Capacidad del equipo']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setParams({ tab: id })}>{label}</button>
        ))}
      </div>
      {error && <div className="alert" role="alert">No pude cargar Créditos: {error}</div>}
      {!d && !error && <div className="empty">Cargando…</div>}
      {d && tab === 'paquetes' && <ListaPaquetes d={d} />}
      {d && tab === 'tarifas' && <TarifasCreditos d={d} recargar={recargar} />}
      {d && tab === 'capacidad' && <Capacidad d={d} />}
    </>
  );
}

function ListaPaquetes({ d }) {
  if (!d.paquetes.length) {
    return <div className="empty">Aún no hay paquetes. Crea el primero con <b>Nuevo paquete</b>: eliges las piezas a las que tiene derecho el cliente y el Hub calcula créditos, precio y capacidad.</div>;
  }
  return (
    <div className="tabla-wrap">
      <table className="tabla">
        <thead><tr><th>Paquete</th><th>Cliente</th><th className="num">Créditos al mes</th><th className="num">Créditos total</th><th className="num">Vigencia</th><th className="num">Mensual</th><th className="num">Total (sin IVA)</th><th>Estado</th></tr></thead>
        <tbody>
          {d.paquetes.map((p) => (
            <tr key={p.id}>
              <td><Link to={`/creditos/${p.id}`}><b>{p.nombre || 'Sin nombre'}</b></Link></td>
              <td>{p.clientes?.nombre || <span className="muted">—</span>}</td>
              <td className="num">{num1(p.creditos_mes ?? p.creditos / (p.meses || 12))}</td>
              <td className="num">{num1(p.creditos)}</td>
              <td className="num">{p.meses} {p.meses === 1 ? 'mes' : 'meses'}</td>
              <td className="num">{cop(p.precio / (p.meses || 12))}</td>
              <td className="num">{cop(p.precio)}</td>
              <td><span className={'chip est-pq-' + p.estado}>{ETIQUETA[p.estado]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TarifasCreditos({ d, recargar }) {
  const [aj, setAj] = useState(d.ajustes);
  const [cambios, setCambios] = useState({});
  const [buscar, setBuscar] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const valorDe = (s, campo) => (cambios[s.id] && campo in cambios[s.id] ? cambios[s.id][campo] : s[campo]);
  const editar = (id, parche) => setCambios((c) => ({ ...c, [id]: { ...(c[id] || {}), ...parche } }));
  const ajCambio = JSON.stringify(aj) !== JSON.stringify(d.ajustes);
  const hay = ajCambio || Object.keys(cambios).length > 0;

  const guardar = async () => {
    setGuardando(true); setError('');
    try {
      if (ajCambio) {
        const { error: e } = await supabase.from('credito_ajustes').update({
          valor_credito: Math.max(1, Math.round(Number(aj.valor_credito) || 0)), horas_mes_persona: Number(aj.horas_mes_persona) || 120, alerta_capacidad: Number(aj.alerta_capacidad) || 0.85,
        }).eq('id', 1);
        if (e) throw e;
      }
      for (const [id, p] of Object.entries(cambios)) {
        const parche = {};
        if ('creditos' in p) parche.creditos = p.creditos === '' || p.creditos === null ? null : Number(p.creditos);
        if ('horas' in p) parche.horas = Number(p.horas) || 0;
        if ('area' in p) parche.area = p.area;
        if ('en_paquetes' in p) parche.en_paquetes = p.en_paquetes;
        const { error: e } = await supabase.from('servicios').update(parche).eq('id', id);
        if (e) throw e;
      }
      setCambios({});
      setAviso('Guardado. Los paquetes que ya armaste conservan sus valores.');
      recargar();
    } catch (e) { setError(e.message || String(e)); } finally { setGuardando(false); }
  };

  const visibles = d.servicios.filter((s) => s.activo && s.nombre.toLowerCase().includes(buscar.toLowerCase()));
  const vc = Number(aj.valor_credito) || 1;

  return (
    <>
      {error && <div className="alert" role="alert">{error}</div>}
      <section className="block">
        <h3>Valor del crédito</h3>
        <div className="grid3">
          <label className="field">1 crédito equivale a (COP, sin IVA)<DineroInput value={aj.valor_credito} onChange={(v) => setAj({ ...aj, valor_credito: v })} /></label>
          <label className="field">Horas productivas al mes por persona<input type="number" min="1" step="1" value={aj.horas_mes_persona} onChange={(e) => setAj({ ...aj, horas_mes_persona: e.target.value })} /></label>
          <label className="field">Avisar cuando el equipo pase de (%)<input type="number" min="10" max="100" step="5" value={Math.round(aj.alerta_capacidad * 100)} onChange={(e) => setAj({ ...aj, alerta_capacidad: Number(e.target.value) / 100 })} /></label>
        </div>
        <p className="muted">Si dejas vacíos los créditos de un servicio, se calculan solos: su valor ÷ {cop(vc)}. Escribe un número para fijarlo a mano. Las horas son las que el equipo tarda en producir esa pieza; empiezan como un estimado, ajústalas a la realidad.</p>
      </section>

      <section className="block">
        <div className="row-inline between wrap">
          <h3>Servicios en créditos</h3>
          <div className="row-inline">
            <input aria-label="Buscar servicio" placeholder="Buscar…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            <button type="button" className="btn btn-dark" disabled={!hay || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </div>
        <div className="tabla-wrap">
          <table className="tabla items tabla-creditos">
            <thead><tr><th>Servicio</th><th className="num">Valor</th><th className="num">Créditos</th><th className="num">Horas equipo</th><th>Área</th><th>En paquetes</th></tr></thead>
            <tbody>
              {visibles.map((s) => {
                const auto = Number(s.valor) > 0 ? Math.max(1, Math.round(Number(s.valor) / vc)) : 0;
                const cr = valorDe(s, 'creditos');
                return (
                  <tr key={s.id} className={valorDe(s, 'en_paquetes') ? '' : 'apagada'}>
                    <td>{s.nombre}</td>
                    <td className="num">{cop(s.valor)}</td>
                    <td className="num"><input type="number" min="0" step="0.5" aria-label={`Créditos de ${s.nombre}`} placeholder={String(auto)} value={cr ?? ''} onChange={(e) => editar(s.id, { creditos: e.target.value })} /></td>
                    <td className="num"><input type="number" min="0" step="0.5" aria-label={`Horas de ${s.nombre}`} value={valorDe(s, 'horas') ?? ''} onChange={(e) => editar(s.id, { horas: e.target.value })} /></td>
                    <td>
                      <select aria-label={`Área de ${s.nombre}`} value={valorDe(s, 'area') || 'diseno'} onChange={(e) => editar(s.id, { area: e.target.value })}>
                        {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{k === 'externo' ? 'Externo' : a.label}</option>)}
                      </select>
                    </td>
                    <td><input type="checkbox" aria-label={`Usar ${s.nombre} en paquetes`} checked={!!valorDe(s, 'en_paquetes')} onChange={(e) => editar(s.id, { en_paquetes: e.target.checked })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

function Capacidad({ d }) {
  const cap = calcularCapacidad(d);
  const alerta = Number(d.ajustes.alerta_capacidad);
  const activos = d.paquetes.filter((p) => p.estado === 'activo');
  return (
    <>
      <p className="muted">Capacidad = personas de cada agenda × {miles(d.ajustes.horas_mes_persona)} horas productivas al mes. “Agendado” es el ritmo real del cronograma en las últimas {SEMANAS} semanas; “Paquetes” son las horas al mes de los {activos.length} paquetes activos. Sumarlos da una proyección prudente: lo de un paquete activo también aparece en el cronograma cuando se agenda.</p>
      <div className="cap-grid">
        {AREAS_EQUIPO.map((area) => {
          const c = cap[area];
          return (
            <div key={area} className="card cap-card">
              <div className="cap-head"><h3>{AREAS[area].label}</h3><span className="cap-pct">{pct(c.ocupacion)}</span></div>
              <Barra ocupacion={c.ocupacion} alerta={alerta} />
              <dl>
                <div><dt>Personas</dt><dd>{c.personas}</dd></div>
                <div><dt>Capacidad</dt><dd>{num1(c.capacidad)} h/mes</dd></div>
                <div><dt>Agendado (ritmo actual)</dt><dd>{num1(c.agendado)} h/mes</dd></div>
                <div><dt>Paquetes activos</dt><dd>{num1(c.paquetes)} h/mes</dd></div>
                <div className="gran"><dt>Libre</dt><dd>{num1(c.libre)} h/mes</dd></div>
              </dl>
              {c.personas === 0
                ? <p className="note nueva">No hay personas en esta agenda: todo lo que vendas aquí necesita a alguien nuevo o un proveedor.</p>
                : c.ocupacion > alerta
                  ? <p className="note nueva">Pasa del {pct(alerta)}. Para vender más aquí conviene sumar capacidad: faltan unas {num1(c.faltan)} h/mes (≈ {Math.max(1, Math.ceil(c.faltan / Number(d.ajustes.horas_mes_persona)))} persona{Math.ceil(c.faltan / Number(d.ajustes.horas_mes_persona)) > 1 ? 's' : ''}).</p>
                  : <p className="note fee">Puedes vender unos <b>{miles(c.creditosLibres)} créditos al mes</b> más de {AREAS[area].label.toLowerCase()} antes de llenar al equipo.</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---- Editor de paquete ------------------------------------------------------------------

let clave = 0;
const filaVacia = () => ({ k: ++clave, servicio_id: '', concepto: '', cantidad_mes: 1, creditos_unidad: 0, horas_unidad: 0, area: 'diseno' });

export function PaqueteEditor() {
  const { id } = useParams();
  const nuevo = id === 'nuevo';
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [pq, setPq] = useState(null);
  const [items, setItems] = useState([filaVacia()]);
  const [manual, setManual] = useState(false); // créditos a vender escritos a mano (para redondear)
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [sucio, setSucio] = useState(false);
  const [nuevoCliente, setNuevoCliente] = useState(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const datos = await cargarDatos();
        if (!vivo) return;
        setD(datos);
        if (nuevo) {
          setPq({ nombre: '', cliente_id: '', estado: 'borrador', creditos: 0, creditos_mes: 0, valor_credito: Number(datos.ajustes.valor_credito), descuento: 0, meses: 12, inicio: hoyBogota(), notas: '' });
        } else {
          const { data, error: e } = await supabase.from('paquetes').select('*').eq('id', id).single();
          if (e) throw new Error('No encontré este paquete.');
          const { data: its } = await supabase.from('paquete_items').select('*').eq('paquete_id', id).order('posicion');
          if (!vivo) return;
          const m = Number(data.meses) || 12;
          setPq({ ...data, cliente_id: data.cliente_id || '', inicio: data.inicio || '', creditos_mes: data.creditos_mes ?? Math.round((Number(data.creditos) / m) * 10) / 10 });
          setItems(its && its.length ? its.map((x) => ({ k: ++clave, ...x, servicio_id: x.servicio_id || '', cantidad_mes: x.cantidad_mes ?? Math.round((Number(x.cantidad) / m) * 10) / 10 })) : [filaVacia()]);
          setManual(true);
        }
      } catch (e) { if (vivo) setError(e.message || String(e)); }
    })();
    return () => { vivo = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const vc = pq ? Number(pq.valor_credito) || 1 : 1;
  const validos = items.filter((it) => it.concepto.trim());
  const meses = Number(pq?.meses) || 12;
  const creditosMesPiezas = validos.reduce((t, it) => t + Number(it.cantidad_mes) * Number(it.creditos_unidad), 0);
  const creditosMes = manual ? Number(pq?.creditos_mes) || 0 : creditosMesPiezas;
  const creditos = creditosMes * meses; // total del paquete en toda la vigencia
  const lista = Math.round(creditos * vc);
  const precio = Math.round(lista * (1 - (Number(pq?.descuento) || 0)));
  const precioMes = Math.round(precio / meses);
  const horasMes = useMemo(() => {
    const out = {};
    validos.forEach((it) => { if (it.area !== 'externo') out[it.area] = (out[it.area] || 0) + Number(it.cantidad_mes) * Number(it.horas_unidad); });
    return out;
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  // Capacidad sin este paquete y con él (si ya está activo, no se cuenta dos veces).
  const capSin = d && pq ? calcularCapacidad(d, {}, nuevo ? null : id) : null;
  const capConEste = d && pq ? calcularCapacidad(d, horasMes, nuevo ? null : id) : null;

  if (error && !pq) return <div className="empty">{error}</div>;
  if (!d || !pq) return <div className="empty">Cargando…</div>;

  const servicios = d.servicios.filter((s) => s.activo && s.en_paquetes);
  const cambiarPq = (campo, valor) => { setPq((p) => ({ ...p, [campo]: valor })); setSucio(true); };
  const cambiarItem = (k, parche) => { setItems((arr) => arr.map((it) => (it.k === k ? { ...it, ...parche } : it))); setSucio(true); };
  const elegir = (k, sid) => {
    const s = servicios.find((x) => x.id === sid);
    if (!s) { cambiarItem(k, { servicio_id: '', concepto: '' }); return; }
    cambiarItem(k, { servicio_id: s.id, concepto: s.nombre, creditos_unidad: creditosDe(s, vc), horas_unidad: Number(s.horas) || 0, area: s.area || 'diseno' });
  };

  const agregarCliente = async () => {
    const nombre = (nuevoCliente || '').trim().replace(/\s+/g, ' ');
    if (!nombre) return;
    const ya = d.clientes.find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
    if (ya) { cambiarPq('cliente_id', ya.id); setNuevoCliente(null); return; }
    const { data: todos } = await supabase.from('clientes').select('id, nombre, posicion');
    const existe = (todos || []).find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
    const r = existe
      ? await supabase.from('clientes').update({ activo: true }).eq('id', existe.id).select('id, nombre').single()
      : await supabase.from('clientes').insert({ nombre, posicion: Math.max(0, ...(todos || []).map((c) => c.posicion || 0)) + 1 }).select('id, nombre').single();
    if (r.error) { setError('No se pudo agregar el cliente: ' + r.error.message); return; }
    setD((x) => ({ ...x, clientes: [...x.clientes, r.data] }));
    cambiarPq('cliente_id', r.data.id);
    setNuevoCliente(null);
  };

  const guardar = async (estado = pq.estado) => {
    if (!pq.nombre.trim()) { setError('Ponle un nombre al paquete.'); return; }
    if (!validos.length) { setError('Agrega al menos una pieza.'); return; }
    if (!(creditos > 0)) { setError('El paquete quedó sin créditos.'); return; }
    setGuardando(true); setError('');
    try {
      const campos = {
        nombre: pq.nombre.trim(), cliente_id: pq.cliente_id || null, estado, creditos, creditos_mes: creditosMes, valor_credito: vc,
        descuento: Number(pq.descuento) || 0, precio, meses: Number(pq.meses) || 12, inicio: pq.inicio || null, notas: pq.notas || '',
      };
      let pid = id;
      if (nuevo) {
        const r = await supabase.from('paquetes').insert(campos).select('id').single();
        if (r.error) throw r.error;
        pid = r.data.id;
      } else {
        const r = await supabase.from('paquetes').update(campos).eq('id', id);
        if (r.error) throw r.error;
      }
      const { data: viejos } = nuevo ? { data: [] } : await supabase.from('paquete_items').select('id').eq('paquete_id', pid);
      const { error: ei } = await supabase.from('paquete_items').insert(validos.map((it, i) => ({
        paquete_id: pid, posicion: i, servicio_id: it.servicio_id || null, concepto: it.concepto.trim(),
        cantidad_mes: Number(it.cantidad_mes) || 1, cantidad: (Number(it.cantidad_mes) || 1) * meses, creditos_unidad: Number(it.creditos_unidad) || 0, horas_unidad: Number(it.horas_unidad) || 0, area: it.area || 'diseno',
      })));
      if (ei) throw ei;
      if (viejos?.length) await supabase.from('paquete_items').delete().in('id', viejos.map((v) => v.id));
      setSucio(false);
      setPq((p) => ({ ...p, estado, creditos, creditos_mes: creditosMes }));
      setManual(true);
      setAviso(estado === 'activo' && pq.estado !== 'activo' ? 'Paquete activado: ya cuenta en la capacidad del equipo.' : 'Paquete guardado.');
      if (nuevo) navigate(`/creditos/${pid}`, { replace: true });
      else setD(await cargarDatos());
    } catch (e) { setError('No se pudo guardar: ' + (e.message || e)); } finally { setGuardando(false); }
  };

  const borrar = async () => {
    if (nuevo) { navigate('/creditos'); return; }
    setGuardando(true);
    const { error: e } = await supabase.from('paquetes').delete().eq('id', id);
    if (e) { setError(e.message); setGuardando(false); return; }
    navigate('/creditos');
  };

  const cliente = d.clientes.find((c) => c.id === pq.cliente_id)?.nombre || '';
  const equivalencias = servicios.map((s) => ({ s, cr: creditosDe(s, vc) })).filter((x) => x.cr > 0 && x.cr <= creditosMes).slice(0, 12);
  const alerta = Number(d.ajustes.alerta_capacidad);
  const fin = pq.inicio ? (() => { const f = new Date(pq.inicio + 'T12:00:00'); f.setMonth(f.getMonth() + (Number(pq.meses) || 12)); f.setDate(f.getDate() - 1); return f.toISOString().slice(0, 10); })() : '';

  return (
    <>
      <header className="page-head no-print">
        <div>
          <span className="eyebrow"><Link to="/creditos">← Créditos</Link></span>
          <h1>{nuevo ? 'Nuevo paquete' : pq.nombre || 'Paquete'}</h1>
          <p>Elige cuántas piezas al mes tiene el cliente. El Hub totaliza por mes y por toda la vigencia, con créditos y precio; puedes redondear los créditos al mes.</p>
        </div>
        <div className="row-inline wrap">
          {!nuevo && <span className={'chip est-pq-' + pq.estado}>{ETIQUETA[pq.estado]}</span>}
          <button type="button" className="btn btn-light" onClick={() => window.print()} disabled={nuevo || sucio} title={nuevo || sucio ? 'Guarda primero' : ''}>Imprimir / PDF para el cliente</button>
          <button type="button" className="btn btn-dark" disabled={guardando} onClick={() => guardar()}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </header>

      {error && <div className="alert no-print" role="alert">{error}</div>}

      <section className="block no-print">
        <div className="grid3 cabecera-pq">
          <label className="field">Nombre del paquete<input value={pq.nombre} onChange={(e) => cambiarPq('nombre', e.target.value)} placeholder="Ej.: Plan contenidos 2027" /></label>
          {nuevoCliente === null ? (
            <label className="field">Cliente
              <select value={pq.cliente_id} onChange={(e) => (e.target.value === '__nuevo__' ? setNuevoCliente('') : cambiarPq('cliente_id', e.target.value))}>
                <option value="">— Sin cliente —</option>
                {d.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                <option value="__nuevo__">+ Agregar cliente nuevo…</option>
              </select>
            </label>
          ) : (
            <div className="field">Cliente nuevo
              <div className="cliente-nuevo">
                <input autoFocus value={nuevoCliente} onChange={(e) => setNuevoCliente(e.target.value)} placeholder="Nombre del cliente" aria-label="Nombre del cliente nuevo"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarCliente(); } if (e.key === 'Escape') setNuevoCliente(null); }} />
                <button type="button" className="btn btn-dark btn-sm" onClick={agregarCliente} disabled={!nuevoCliente.trim()}>Agregar</button>
                <button type="button" className="btn btn-light btn-sm" onClick={() => setNuevoCliente(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <label className="field">Vigencia (meses)<input type="number" min="1" max="60" step="1" value={pq.meses} onChange={(e) => cambiarPq('meses', e.target.value)} /></label>
          <label className="field">Inicio<input type="date" value={pq.inicio || ''} onChange={(e) => cambiarPq('inicio', e.target.value)} /></label>
        </div>
      </section>

      <section className="block no-print">
        <h3>Piezas a las que tiene derecho</h3>
        <div className="tabla-wrap">
          <table className="tabla items tabla-pq">
            <thead><tr><th>Pieza</th><th className="num">Por mes</th><th className="num">Total ({meses} {meses === 1 ? 'mes' : 'meses'})</th><th className="num">Créditos c/u</th><th className="num">Créditos al mes</th><th className="num">Créditos total</th><th className="num">Horas al mes</th><th aria-label="Quitar" /></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.k}>
                  <td>
                    <select aria-label="Pieza" value={it.servicio_id} onChange={(e) => elegir(it.k, e.target.value)}>
                      <option value="">{it.concepto && !it.servicio_id ? it.concepto : '— Elige una pieza —'}</option>
                      {Object.keys(AREAS).map((area) => {
                        const deArea = servicios.filter((s) => (s.area || 'diseno') === area);
                        return deArea.length ? <optgroup key={area} label={AREAS[area].label}>{deArea.map((s) => <option key={s.id} value={s.id}>{s.nombre} · {creditosDe(s, vc)} cr</option>)}</optgroup> : null;
                      })}
                    </select>
                  </td>
                  <td className="num"><input type="number" min="0.5" step="0.5" aria-label="Piezas por mes" value={it.cantidad_mes} onChange={(e) => cambiarItem(it.k, { cantidad_mes: e.target.value })} /></td>
                  <td className="num">{num1(Number(it.cantidad_mes) * meses)}</td>
                  <td className="num"><input type="number" min="0" step="0.5" aria-label="Créditos por pieza" value={it.creditos_unidad} onChange={(e) => cambiarItem(it.k, { creditos_unidad: e.target.value })} /></td>
                  <td className="num"><b>{num1(Number(it.cantidad_mes) * Number(it.creditos_unidad))}</b></td>
                  <td className="num">{num1(Number(it.cantidad_mes) * Number(it.creditos_unidad) * meses)}</td>
                  <td className="num">{it.area === 'externo' ? <span className="muted">externo</span> : `${num1(Number(it.cantidad_mes) * Number(it.horas_unidad))} h`}</td>
                  <td><button type="button" className="icon-btn danger" aria-label="Quitar pieza" onClick={() => { setItems((a) => (a.length > 1 ? a.filter((x) => x.k !== it.k) : [filaVacia()])); setSucio(true); }}>×</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="fila-total">
                <td>Total</td>
                <td className="num">{num1(validos.reduce((t, it) => t + Number(it.cantidad_mes), 0))} piezas</td>
                <td className="num">{num1(validos.reduce((t, it) => t + Number(it.cantidad_mes), 0) * meses)} piezas</td>
                <td />
                <td className="num">{num1(creditosMesPiezas)}</td>
                <td className="num">{num1(creditosMesPiezas * meses)}</td>
                <td className="num">{num1(Object.values(horasMes).reduce((t, h) => t + h, 0))} h</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <button type="button" className="btn-dashed" onClick={() => setItems((a) => [...a, filaVacia()])}>+ Agregar pieza</button>
      </section>

      <section className="block no-print">
        <div className="totales">
          <div className="grid3 pq-precio">
            <label className="field">Créditos al mes a vender
              <input type="number" min="0" step="1" value={manual ? pq.creditos_mes : creditosMesPiezas} onChange={(e) => { setManual(true); cambiarPq('creditos_mes', e.target.value); }} />
            </label>
            <label className="field">Valor del crédito<DineroInput value={pq.valor_credito} onChange={(v) => cambiarPq('valor_credito', v)} /></label>
            <label className="field">Descuento (%)<input type="number" min="0" max="90" step="1" value={Math.round((Number(pq.descuento) || 0) * 100)} onChange={(e) => cambiarPq('descuento', Number(e.target.value) / 100)} /></label>
          </div>
          <dl>
            <div><dt>Créditos de las piezas al mes</dt><dd>{num1(creditosMesPiezas)}</dd></div>
            {manual && Math.abs(creditosMes - creditosMesPiezas) > 0.01 && (
              <div><dt>{creditosMes > creditosMesPiezas ? 'Créditos libres al mes para otras piezas' : 'Faltan créditos al mes para las piezas'}</dt><dd>{num1(Math.abs(creditosMes - creditosMesPiezas))}</dd></div>
            )}
            <div><dt>Créditos al mes</dt><dd>{num1(creditosMes)}</dd></div>
            <div><dt>Créditos del paquete ({num1(creditosMes)} × {meses} {meses === 1 ? 'mes' : 'meses'})</dt><dd>{num1(creditos)}</dd></div>
            <div><dt>Valor de lista ({num1(creditos)} × {cop(vc)})</dt><dd>{cop(lista)}</dd></div>
            {Number(pq.descuento) > 0 && <div><dt>Descuento {pct(pq.descuento)}</dt><dd>− {cop(lista - precio)}</dd></div>}
            <div className="gran"><dt>Valor mensual (sin IVA)</dt><dd>{cop(precioMes)}</dd></div>
            <div className="gran"><dt>Total del paquete (sin IVA)</dt><dd>{cop(precio)}</dd></div>
            <div><dt>Cada crédito le sale a</dt><dd>{cop(creditos ? precio / creditos : 0)}</dd></div>
          </dl>
        </div>
        {manual && Math.abs(creditosMes - creditosMesPiezas) > 0.01 && <button type="button" className="btn-dashed" onClick={() => { setManual(false); setSucio(true); }}>Usar los créditos de las piezas ({num1(creditosMesPiezas)} al mes)</button>}
        <label className="field">Notas para el cliente (salen en el PDF)<textarea rows={3} value={pq.notas} onChange={(e) => cambiarPq('notas', e.target.value)} placeholder="Ej.: Los créditos no usados no se acumulan al siguiente periodo." /></label>
      </section>

      <section className="block no-print">
        <h3>¿Le cabe al equipo? <small>· horas al mes de este paquete</small></h3>
        <div className="cap-grid">
          {AREAS_EQUIPO.filter((a) => (horasMes[a] || 0) > 0).map((area) => {
            const antes = capSin[area], con = capConEste[area];
            return (
              <div key={area} className="card cap-card">
                <div className="cap-head"><h3>{AREAS[area].label}</h3><span className="cap-pct">{pct(con.ocupacion)}</span></div>
                <Barra ocupacion={con.ocupacion} alerta={alerta} />
                <p className="muted">Este paquete pide <b>{num1(horasMes[area])} h/mes</b>. Libre sin este paquete: {num1(antes.libre)} h/mes.</p>
                {con.personas === 0
                  ? <p className="note nueva">No hay personas en la agenda de {AREAS[area].agenda}: esto lo haría alguien nuevo o un proveedor.</p>
                  : con.ocupacion > 1
                    ? <p className="note nueva">No cabe: el equipo quedaría al {pct(con.ocupacion)}. Faltan unas {num1(con.usado - con.capacidad)} h/mes.</p>
                    : con.ocupacion > alerta
                      ? <p className="note nueva">Cabe, pero el equipo quedaría al {pct(con.ocupacion)}. Es momento de pensar en contratar.</p>
                      : <p className="note fee">Cabe bien: el equipo quedaría al {pct(con.ocupacion)}.</p>}
              </div>
            );
          })}
          {!AREAS_EQUIPO.some((a) => (horasMes[a] || 0) > 0) && <p className="muted">Agrega piezas para ver cuánto ocupa del equipo.</p>}
        </div>
      </section>

      {equivalencias.length > 0 && (
        <section className="block no-print">
          <h3>Con {num1(creditosMes)} créditos al mes el cliente podría pedir cada mes, por ejemplo</h3>
          <div className="equivalencias">
            {equivalencias.map(({ s, cr }) => <span key={s.id}><b>{miles(Math.floor(creditosMes / cr))}</b> {s.nombre}</span>)}
          </div>
        </section>
      )}

      <div className="actions no-print">
        {!nuevo && pq.estado !== 'activo' && <button type="button" className="btn btn-dark" disabled={guardando} onClick={() => guardar('activo')}>Activar paquete (lo compró)</button>}
        {!nuevo && pq.estado === 'activo' && <button type="button" className="btn btn-light" disabled={guardando} onClick={() => guardar('terminado')}>Marcar como terminado</button>}
        {!nuevo && pq.estado !== 'borrador' && <button type="button" className="btn btn-light" disabled={guardando} onClick={() => guardar('borrador')}>Volver a borrador</button>}
        <span style={{ flex: 1 }} />
        {(nuevo || pq.estado === 'borrador') && <button type="button" className="btn btn-light danger-txt" disabled={guardando} onClick={borrar}>{nuevo ? 'Cancelar' : 'Borrar paquete'}</button>}
      </div>

      {/* Hoja para el cliente (solo al imprimir) */}
      <div className="hoja">
        <div className="hoja-top">
          <img src="/logo.svg" alt="OLOVER" />
          <div style={{ textAlign: 'right' }}><b>Plan de créditos</b><br />{fechaLarga(hoyBogota())}</div>
        </div>
        <h2 style={{ margin: '0 0 4px' }}>{pq.nombre}</h2>
        {cliente && <p style={{ margin: '0 0 16px' }}>Para: <b>{cliente}</b></p>}
        <p style={{ margin: '0 0 16px' }}>
          <b>{num1(creditosMes)} créditos al mes</b> ({num1(creditos)} en total) · vigencia de {meses} {meses === 1 ? 'mes' : 'meses'}
          {pq.inicio ? ` (del ${fechaLarga(pq.inicio)} al ${fechaLarga(fin)})` : ''}
        </p>
        <h3>Piezas incluidas</h3>
        <table className="tabla">
          <thead><tr><th>Pieza</th><th className="num">Por mes</th><th className="num">Total vigencia</th><th className="num">Créditos al mes</th></tr></thead>
          <tbody>{validos.map((it) => <tr key={it.k}><td>{it.concepto}</td><td className="num">{num1(it.cantidad_mes)}</td><td className="num">{num1(Number(it.cantidad_mes) * meses)}</td><td className="num">{num1(Number(it.cantidad_mes) * Number(it.creditos_unidad))}</td></tr>)}</tbody>
        </table>
        <dl className="hoja-tot" style={{ marginTop: 16 }}>
          <div><dt>Créditos al mes</dt><dd>{num1(creditosMes)}</dd></div>
          <div><dt>Créditos en toda la vigencia</dt><dd>{num1(creditos)}</dd></div>
          <div><dt>Inversión mensual (más IVA)</dt><dd>{cop(precioMes)}</dd></div>
          <div className="gran"><dt>Inversión total (más IVA)</dt><dd>{cop(precio)}</dd></div>
        </dl>
        {equivalencias.length > 0 && (
          <>
            <h3 style={{ marginTop: 20 }}>Cómo puedes usar tus créditos</h3>
            <p style={{ margin: '0 0 8px' }}>Los créditos se descuentan según la pieza que pidas. Como referencia, con tus {num1(creditosMes)} créditos de cada mes puedes pedir:</p>
            <table className="tabla">
              <thead><tr><th>Pieza</th><th className="num">Créditos c/u</th><th className="num">Hasta</th></tr></thead>
              <tbody>{equivalencias.map(({ s, cr }) => <tr key={s.id}><td>{s.nombre}</td><td className="num">{num1(cr)}</td><td className="num">{miles(Math.floor(creditosMes / cr))}</td></tr>)}</tbody>
            </table>
          </>
        )}
        {pq.notas && <p style={{ marginTop: 16, whiteSpace: 'pre-line' }}>{pq.notas}</p>}
      </div>
      {aviso && <div className="toast no-print" role="status">{aviso}</div>}
    </>
  );
}
