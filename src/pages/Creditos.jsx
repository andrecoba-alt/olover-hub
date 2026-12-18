// Créditos: paquetes prepagados por cliente, equivalencia de cada servicio en créditos
// y capacidad del equipo (hasta dónde vender, cuándo contratar). Solo administración.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { cop, fechaLarga, hoyBogota, miles } from '../lib/moneda.js';
import DineroInput from '../components/DineroInput.jsx';
import { anioCapacidad, horasServicio, modeloCapacidad } from '../lib/capacidad.js';
import { bolsaRodaje, tarifasRodaje } from '../lib/rodaje.js';
import { mezclaEjemplo } from '../lib/ejemploMezcla.js';

export const AREAS = {
  diseno: { label: 'Diseño', agenda: 'disenadores' },
  animacion: { label: 'Animación', agenda: 'animadores' },
  audiovisual: { label: 'Audiovisual', agenda: 'proveedores' },
  externo: { label: 'Externo (no usa horas del equipo)', agenda: null },
};
export { CATEGORIAS } from '../lib/categorias.js';
import { CATEGORIAS, categoriaDe } from '../lib/categorias.js';
// Capacidad de planta: diseño y animación. El rodaje es con audiovisuales externos y va en la bolsa de rodaje.
const AREAS_EQUIPO = ['diseno', 'animacion'];
const ESTADOS = [['borrador', 'Borrador'], ['activo', 'Activo'], ['terminado', 'Terminado']];
const ETIQUETA = Object.fromEntries(ESTADOS);
const SEMANAS = 4; // ritmo del cronograma: últimas 4 semanas

const num1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
// El PDF comparativo queda guardado pero oculto mientras se mejora.
const VER_COMPARATIVO = false;
const pct = (n) => `${Math.round((Number(n) || 0) * 100)} %`;

// Créditos de un servicio: el que pusiste a mano o, si está vacío, su valor ÷ valor del crédito.
export const creditosDe = (s, valorCredito) => {
  if (s.creditos !== null && s.creditos !== undefined && s.creditos !== '') return Number(s.creditos);
  return Number(s.valor) > 0 ? Math.max(0.1, Math.round((Number(s.valor) / Number(valorCredito || 1)) * 10) / 10) : 0;
};

// ---- Datos compartidos ------------------------------------------------------------------

async function cargarDatos() {
  const desde = new Date(Date.now() - SEMANAS * 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  const [a, s, c, p, it, pe, ho, pr, cp, ct, cf] = await Promise.all([
    supabase.from('credito_ajustes').select('*').eq('id', 1).single(),
    supabase.from('servicios').select('*').order('posicion').order('nombre'),
    supabase.from('clientes').select('id, nombre').eq('activo', true).order('posicion'),
    supabase.from('paquetes').select('*, clientes(nombre)').order('created_at', { ascending: false }),
    supabase.from('paquete_items').select('paquete_id, servicio_id, cantidad, horas_unidad, area'),
    supabase.from('personas').select('id, nombre, agenda_id').eq('activo', true),
    supabase.from('horarios').select('persona_id, horas, fecha, tareas!inner(eliminada_at)').gte('fecha', desde).lte('fecha', hoyBogota()).is('tareas.eliminada_at', null).limit(10000),
    supabase.from('propuestas_creditos').select('*, clientes(nombre)').order('created_at', { ascending: false }),
    supabase.from('capacidad_personas').select('*'),
    supabase.from('capacidad_tasas').select('*'),
    supabase.from('capacidad_familias').select('*').order('orden'),
  ]);
  const e = a.error || s.error || c.error || p.error || it.error || pe.error || ho.error;
  if (e) throw e;
  const d = { ajustes: a.data, servicios: s.data, clientes: c.data, paquetes: p.data, items: it.data, personas: pe.data, horarios: ho.data, propuestas: pr.error ? [] : pr.data,
    capPersonas: cp.error ? [] : cp.data, tasas: ct.error ? [] : ct.data, familias: cf.error ? [] : cf.data };
  d.modelo = modeloCapacidad(d);
  return d;
}

// Capacidad por área con datos reales: horas de producción de las personas incluidas × % del equipo para planes.
// Se compara con las horas al mes que piden los planes activos (y el que estás armando).
function calcularCapacidad(d, extra = {}, excluirPaquete = null) {
  const m = d.modelo;
  const ded = Number(d.ajustes.dedicacion ?? 0.5);
  const activos = new Set(d.paquetes.filter((p) => p.estado === 'activo' && p.id !== excluirPaquete).map((p) => p.id));
  const mesesDe = Object.fromEntries(d.paquetes.map((p) => [p.id, p.meses || 12]));
  const svDe = Object.fromEntries(d.servicios.map((s) => [s.id, s]));
  const out = {};
  AREAS_EQUIPO.forEach((area) => {
    const A = m.areas[area];
    const capacidad = A.horasProd * ded;
    const paquetes = d.items.filter((i) => activos.has(i.paquete_id) && i.area === area)
      .reduce((t, i) => {
        const sv = svDe[i.servicio_id];
        const h = sv && sv.familia ? horasServicio(sv, m) : Number(i.horas_unidad);
        return t + (Number(i.cantidad) * h) / mesesDe[i.paquete_id];
      }, 0);
    const nuevo = extra[area] || 0;
    const usado = paquetes + nuevo;
    const libre = Math.max(0, capacidad - usado);
    const ratio = d.servicios.filter((s) => s.activo && s.en_paquetes && s.area === area && horasServicio(s, m) > 0);
    const credPorHora = ratio.length ? ratio.reduce((t, s) => t + creditosDe(s, d.ajustes.valor_credito), 0) / ratio.reduce((t, s) => t + horasServicio(s, m), 0) : 0;
    const exceso = Math.max(0, usado - capacidad);
    out[area] = {
      personas: A.personas, capacidad, agendado: 0, paquetes, nuevo, usado, libre, dedicacion: ded,
      ocupacion: capacidad ? usado / capacidad : (usado > 0 ? 9.99 : 0),
      creditosLibres: Math.floor(libre * credPorHora),
      faltan: exceso,
      // personas nuevas para cubrir el exceso, si cada una dedicara el mismo % a planes
      personasFaltan: exceso > 0 ? Math.ceil(exceso / Math.max(1, A.horasPersona * ded)) : 0,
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
        {tab === 'paquetes' && (
          <div className="row-inline wrap">
            <Link className="btn btn-light" to="/creditos/nuevo">+ Paquete suelto</Link>
            <Link className="btn btn-dark" to="/creditos/propuesta/nueva"><span style={{ color: 'var(--lime)' }}>+</span> Nueva propuesta</Link>
          </div>
        )}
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
      {d && tab === 'capacidad' && <Capacidad d={d} recargar={recargar} />}
    </>
  );
}

function ListaPaquetes({ d }) {
  const conteo = (pid) => d.paquetes.filter((x) => x.propuesta_id === pid).length;
  const propuestas = d.propuestas?.length ? (
    <>
      <h3 className="ini-sub">Propuestas</h3>
      <div className="tabla-wrap">
        <table className="tabla">
          <thead><tr><th>Propuesta</th><th>Cliente</th><th className="num">Opciones</th><th>Fecha</th></tr></thead>
          <tbody>
            {d.propuestas.map((pr) => (
              <tr key={pr.id}>
                <td><Link to={`/creditos/propuesta/${pr.id}`}><b>{pr.titulo || 'Propuesta de planes'}</b></Link></td>
                <td>{pr.clientes?.nombre || <span className="muted">—</span>}</td>
                <td className="num">{conteo(pr.id)}</td>
                <td>{fechaLarga(pr.fecha)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="ini-sub">Paquetes</h3>
    </>
  ) : null;
  if (!d.paquetes.length && !d.propuestas?.length) {
    return <div className="empty">Aún no hay propuestas ni paquetes. Crea una <b>Nueva propuesta</b> para ofrecerle al cliente varias opciones de paquete en un solo PDF.</div>;
  }
  if (!d.paquetes.length) return propuestas;
  return (
    <>
    {propuestas}
    <div className="tabla-wrap">
      <table className="tabla">
        <thead><tr><th>Paquete</th><th>Cliente</th><th className="num">Créditos</th><th className="num">Vigencia</th><th className="num">Precio (sin IVA)</th><th>Estado</th></tr></thead>
        <tbody>
          {d.paquetes.map((p) => (
            <tr key={p.id}>
              <td><Link to={`/creditos/${p.id}`}><b>{p.nombre || 'Sin nombre'}</b></Link></td>
              <td>{p.clientes?.nombre || <span className="muted">—</span>}</td>
              <td className="num">{num1(p.creditos)}</td>
              <td className="num">{p.meses} {p.meses === 1 ? 'mes' : 'meses'}</td>
              <td className="num">{cop(p.precio)}</td>
              <td><span className={'chip est-pq-' + p.estado}>{ETIQUETA[p.estado]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function TarifasCreditos({ d, recargar }) {
  const [aj, setAj] = useState(d.ajustes);
  const [nuevoSv, setNuevoSv] = useState(null);
  const areaDeCategoria = (c) => ({ diseno: 'diseno', animacion: 'animacion', edicion: 'animacion', audiovisual: 'audiovisual' }[c] || 'externo');
  const crearServicio = async () => {
    const nombre = (nuevoSv.nombre || '').trim();
    if (!nombre) { setError('Escribe el nombre del servicio.'); return; }
    if (d.servicios.some((x) => x.activo && x.nombre.toLowerCase() === nombre.toLowerCase())) { setError('Ya hay un servicio con ese nombre.'); return; }
    const inactivo = d.servicios.find((x) => !x.activo && x.nombre.toLowerCase() === nombre.toLowerCase());
    const campos = { nombre, categoria: nuevoSv.categoria, area: areaDeCategoria(nuevoSv.categoria), valor: Math.round(Number(nuevoSv.valor) || 0), descripcion: (nuevoSv.descripcion || '').trim(), activo: true, en_paquetes: true };
    const r = inactivo
      ? await supabase.from('servicios').update(campos).eq('id', inactivo.id)
      : await supabase.from('servicios').insert({ ...campos, posicion: Math.max(0, ...d.servicios.map((x) => x.posicion || 0)) + 1 });
    if (r.error) { setError(r.error.message); return; }
    setNuevoSv(null); setError(''); setAviso(`"${nombre}" agregado.`); recargar();
  };
  const quitarServicio = async (sv) => {
    if (!window.confirm(`¿Quitar "${sv.nombre}" del tarifario? Las cotizaciones y planes que ya lo tienen no cambian.`)) return;
    const r = await supabase.from('servicios').update({ activo: false }).eq('id', sv.id);
    if (r.error) { setError(r.error.message); return; }
    setAviso(`"${sv.nombre}" quitado del tarifario.`); recargar();
  };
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
    setError('');
    // Antes de guardar nada: ningún nombre puede quedar repetido (incluye servicios desactivados)
    const renombres = Object.entries(cambios).filter(([, p]) => 'nombre' in p).map(([id, p]) => [id, (p.nombre || '').trim()]);
    if (renombres.some(([, n]) => !n)) { setError('Un servicio no puede quedar sin nombre.'); return; }
    const finales = new Map(d.servicios.map((x) => [x.id, x.nombre.trim()]));
    renombres.forEach(([id, n]) => finales.set(id, n));
    for (const [id, n] of renombres) {
      const otro = d.servicios.find((x) => x.id !== id && finales.get(x.id) === n);
      if (otro) {
        setError(`Ya existe un servicio llamado «${n}»${otro.activo ? '' : ' (está desactivado, por eso no lo ves en la lista)'}. Cambia el nombre de uno de los dos y vuelve a guardar. No se guardó ningún cambio.`);
        return;
      }
    }
    setGuardando(true);
    try {
      // Si dos servicios intercambian nombres, primero se les pone un nombre temporal
      for (const [id] of renombres) {
        const { error: e } = await supabase.from('servicios').update({ nombre: `__cambio__${id}` }).eq('id', id);
        if (e) throw e;
      }
      if (ajCambio) {
        const { error: e } = await supabase.from('credito_ajustes').update({
          valor_credito: Math.max(1, Math.round(Number(aj.valor_credito) || 0)), horas_mes_persona: Number(aj.horas_mes_persona) || 120, alerta_capacidad: Number(aj.alerta_capacidad) || 0.85,
          rodaje: Object.fromEntries(Object.entries(tarifasRodaje(aj.rodaje)).map(([k, v]) => [k, Math.round(Number(v) || 0)])),
        }).eq('id', 1);
        if (e) throw e;
      }
      for (const [id, p] of Object.entries(cambios)) {
        const parche = {};
        if ('nombre' in p) { const n = (p.nombre || '').trim(); if (!n) throw new Error('Un servicio no puede quedar sin nombre.'); parche.nombre = n; }
        if ('valor' in p) parche.valor = Math.max(0, Math.round(Number(p.valor) || 0));
        if ('categoria' in p) parche.categoria = p.categoria || null;
        if ('creditos' in p) parche.creditos = p.creditos === '' || p.creditos === null ? null : Number(p.creditos);
        if ('horas' in p) parche.horas = Number(p.horas) || 0;
        if ('area' in p) parche.area = p.area;
        if ('en_paquetes' in p) parche.en_paquetes = p.en_paquetes;
        if ('descripcion' in p) parche.descripcion = (p.descripcion || '').trim();
        if ('familia' in p) parche.familia = p.familia || null;
        if ('equivalencia' in p) parche.equivalencia = p.equivalencia === '' || p.equivalencia === null ? null : Number(p.equivalencia);
        // con tipo de pieza, las horas salen de la capacidad real del equipo
        const svN = { ...d.servicios.find((x) => x.id === id), ...parche };
        if (svN.familia) { const h = horasServicio(svN, d.modelo); if (h > 0) parche.horas = Math.round(h * 10) / 10; }
        const { error: e } = await supabase.from('servicios').update(parche).eq('id', id);
        if (e) throw e;
      }
      setCambios({});
      setAviso('Guardado. Los paquetes que ya armaste conservan sus valores.');
      recargar();
    } catch (e) {
      setError(e.code === '23505' ? 'Hay dos servicios con el mismo nombre. Revisa los nombres y vuelve a guardar.' : (e.message || String(e)));
      recargar();
    } finally { setGuardando(false); }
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
          <label className="field">Avisar cuando el equipo pase de (%)<input type="number" min="10" max="100" step="5" value={Math.round(aj.alerta_capacidad * 100)} onChange={(e) => setAj({ ...aj, alerta_capacidad: Number(e.target.value) / 100 })} /></label>
        </div>
        <p className="muted">Si dejas vacíos los créditos de un servicio, se calculan solos: su valor ÷ {cop(vc)}. Escribe un número para fijarlo a mano. Cada servicio equivale a un número de piezas de un tipo (por ejemplo, una animación de 3 minutos = 3,5 animaciones de 1 minuto); sus horas salen solas de lo que saca el equipo en la pestaña Capacidad del equipo.</p>
      </section>

      <section className="block">
        <h3>Producción audiovisual (bolsa de rodaje) <small>· lo que cuesta antes y en la bolsa del fee</small></h3>
        <div className="grid3">
          {[['hora', 'Hora suelta · fuera del plan'], ['hora_plan', 'Hora suelta · en bolsa'], ['media_normal', 'Media jornada · tarifa normal'], ['media_plan', 'Media jornada · en bolsa'], ['completa_normal', 'Jornada completa · tarifa normal'], ['completa_plan', 'Jornada completa · en bolsa']].map(([k, l]) => (
            <label key={k} className="field">{l}<DineroInput value={tarifasRodaje(aj.rodaje)[k]} onChange={(v) => setAj({ ...aj, rodaje: { ...tarifasRodaje(aj.rodaje), [k]: v } })} /></label>
          ))}
        </div>
      </section>

      <section className="block">
        <div className="row-inline between wrap">
          <h3>Servicios en créditos</h3>
          <div className="row-inline">
            <input aria-label="Buscar servicio" placeholder="Buscar…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            <button type="button" className="btn btn-dark" disabled={!hay || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </div>
        {nuevoSv ? (
          <div className="nuevo-servicio">
            <label className="field" style={{ gridColumn: 'span 2' }}>Nombre del servicio<input autoFocus value={nuevoSv.nombre} onChange={(e) => setNuevoSv({ ...nuevoSv, nombre: e.target.value })} placeholder="Ej.: Reel editado con material grabado" /></label>
            <label className="field">Categoría
              <select value={nuevoSv.categoria} onChange={(e) => setNuevoSv({ ...nuevoSv, categoria: e.target.value })}>
                {CATEGORIAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="field">Valor (COP, sin IVA)<DineroInput value={nuevoSv.valor} onChange={(v) => setNuevoSv({ ...nuevoSv, valor: v })} placeholder="Ej.: 450.000" /></label>
            <label className="field" style={{ gridColumn: '1 / -1' }}>Descripción para el cliente<input value={nuevoSv.descripcion} onChange={(e) => setNuevoSv({ ...nuevoSv, descripcion: e.target.value })} placeholder="Qué incluye. Ej.: … Incluye 2 rondas de ajustes." /></label>
            <div className="row-inline" style={{ gridColumn: '1 / -1', gap: 8 }}>
              <button type="button" className="btn btn-dark" onClick={crearServicio}>Agregar al tarifario</button>
              <button type="button" className="btn btn-light" onClick={() => { setNuevoSv(null); setError(''); }}>Cancelar</button>
              <small className="muted">Después le asignas su tipo de pieza en "Equivale a" para que el Hub calcule sus horas.</small>
            </div>
          </div>
        ) : (
          <button type="button" className="btn-dashed" style={{ alignSelf: 'flex-start' }} onClick={() => setNuevoSv({ nombre: '', categoria: 'diseno', valor: '', descripcion: '' })}>+ Agregar servicio</button>
        )}
        <div className="tabla-wrap">
          <table className="tabla items tabla-creditos">
            <thead><tr><th>Servicio</th><th>Descripción para el cliente</th><th className="num">Valor</th><th className="num">Créditos</th><th>Equivale a</th><th className="num">Horas equipo</th><th>Área</th><th>En paquetes</th><th aria-label="Quitar" /></tr></thead>
            <tbody>
              {CATEGORIAS.flatMap(([cat, catLabel]) => {
                const deCat = visibles.filter((x) => categoriaDe({ ...x, categoria: valorDe(x, 'categoria') }) === cat);
                if (!deCat.length) return [];
                return [<tr key={'cat-' + cat} className="fila-categoria"><td colSpan={9}>{catLabel} <small>· {deCat.length}</small></td></tr>, ...deCat.map((s) => {
                const valorAct = Number(valorDe(s, "valor")) || 0;
                const auto = valorAct > 0 ? Math.max(0.1, Math.round((valorAct / vc) * 10) / 10) : 0;
                const cr = valorDe(s, 'creditos');
                return (
                  <tr key={s.id} className={valorDe(s, 'en_paquetes') ? '' : 'apagada'}>
                    <td>
                      <input className="nombre-servicio" aria-label={`Nombre de ${s.nombre}`} value={valorDe(s, 'nombre') ?? ''} onChange={(e) => editar(s.id, { nombre: e.target.value })} />
                      <select className="cat-select" aria-label={`Categoría de ${s.nombre}`} value={categoriaDe({ ...s, categoria: valorDe(s, 'categoria') })} onChange={(e) => editar(s.id, { categoria: e.target.value })}>
                        {CATEGORIAS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </td>
                    <td><textarea rows={2} className="desc-input" aria-label={`Descripción de ${s.nombre}`} placeholder="Qué incluye, formatos, rondas de cambios…" value={valorDe(s, 'descripcion') ?? ''} onChange={(e) => editar(s.id, { descripcion: e.target.value })} /></td>
                    <td className="num td-valor">
                      <DineroInput ariaLabel={`Valor de ${s.nombre}`} value={valorDe(s, 'valor') ?? ''} onChange={(v) => editar(s.id, { valor: v })} />
                      {Number(s.valor_2026) > 0 && <small className="valor-antes">2026: {cop(s.valor_2026)}</small>}
                    </td>
                    <td className="num"><input type="number" min="0" step="0.1" aria-label={`Créditos de ${s.nombre}`} placeholder={num1(auto)} value={cr ?? ''} onChange={(e) => editar(s.id, { creditos: e.target.value })} /></td>
                    <td className="equiv">
                      {(() => {
                        const area = valorDe(s, 'area');
                        const fams = d.familias.filter((f) => f.area === area);
                        if (!fams.length) return <span className="muted">—</span>;
                        return (
                          <>
                            <input type="number" min="0" step="0.1" aria-label={`Equivalencia de ${s.nombre}`} value={valorDe(s, 'equivalencia') ?? ''} placeholder="1" onChange={(e) => editar(s.id, { equivalencia: e.target.value })} disabled={!valorDe(s, 'familia')} />
                            <select aria-label={`Tipo de pieza de ${s.nombre}`} value={valorDe(s, 'familia') || ''} onChange={(e) => editar(s.id, { familia: e.target.value })}>
                              <option value="">— Horas a mano —</option>
                              {fams.map((f) => <option key={f.clave} value={f.clave}>{f.nombre}</option>)}
                            </select>
                          </>
                        );
                      })()}
                    </td>
                    <td className="num">{valorDe(s, 'familia')
                      ? <span title="Sale de la capacidad real del equipo">{num1(horasServicio({ ...s, familia: valorDe(s, 'familia'), equivalencia: valorDe(s, 'equivalencia') }, d.modelo))} h</span>
                      : <input type="number" min="0" step="0.5" aria-label={`Horas de ${s.nombre}`} value={valorDe(s, 'horas') ?? ''} onChange={(e) => editar(s.id, { horas: e.target.value })} />}</td>
                    <td>
                      <select aria-label={`Área de ${s.nombre}`} value={valorDe(s, 'area') || 'diseno'} onChange={(e) => editar(s.id, { area: e.target.value })}>
                        {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{k === 'externo' ? 'Externo' : a.label}</option>)}
                      </select>
                    </td>
                    <td><input type="checkbox" aria-label={`Usar ${s.nombre} en paquetes`} checked={!!valorDe(s, 'en_paquetes')} onChange={(e) => editar(s.id, { en_paquetes: e.target.checked })} /></td>
                    <td><button type="button" className="icon-btn danger" aria-label={`Quitar ${s.nombre}`} title="Quitar del tarifario" onClick={() => quitarServicio(s)}>×</button></td>
                  </tr>
                );
              })];
              })}
            </tbody>
          </table>
        </div>
      </section>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

function Capacidad({ d, recargar }) {
  const [cp, setCp] = useState(() => d.capPersonas.map((x) => ({ ...x })));
  const [ts, setTs] = useState(() => d.tasas.map((x) => ({ ...x })));
  const [ded, setDed] = useState(Number(d.ajustes.dedicacion ?? 0.5));
  const [sucio, setSucio] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState('');
  const [anio, setAnio] = useState(anioCapacidad());
  useEffect(() => { setCp(d.capPersonas.map((x) => ({ ...x }))); setTs(d.tasas.map((x) => ({ ...x }))); setDed(Number(d.ajustes.dedicacion ?? 0.5)); setSucio(false); }, [d]);

  const [fs, setFs] = useState(() => d.familias.map((x) => ({ ...x })));
  const [editTipos, setEditTipos] = useState(null); // área cuyos tipos de pieza se están editando
  useEffect(() => { setFs(d.familias.map((x) => ({ ...x }))); }, [d.familias]);
  const m = useMemo(() => modeloCapacidad({ capPersonas: cp.map((x) => ({ ...x, vacaciones: 0 })), tasas: ts, familias: fs, personas: d.personas, anio }), [cp, ts, fs, d.personas, anio]);
  const cambiarTipo = (clave, nombre) => { setFs((arr) => arr.map((f) => (f.clave === clave ? { ...f, nombre } : f))); setSucio(true); };
  const quitarTipo = (f) => {
    const usan = d.servicios.filter((s) => s.familia === f.clave).length;
    if (!window.confirm(`¿Quitar "${f.nombre}"?${usan ? ` ${usan} servicio${usan > 1 ? 's' : ''} de Tarifas quedarán sin tipo de pieza (sus horas se escriben a mano).` : ''}`)) return;
    setFs((arr) => arr.filter((x) => x.clave !== f.clave)); setTs((arr) => arr.filter((t) => t.familia !== f.clave)); setSucio(true);
  };
  const agregarTipo = (area) => {
    const clave = 'f_' + crypto.randomUUID().slice(0, 8);
    setFs((arr) => [...arr, { clave, area, nombre: '', orden: Math.max(0, ...arr.map((x) => x.orden || 0)) + 1, nueva: true }]); setSucio(true);
  };
  const dTmp = useMemo(() => ({ ...d, modelo: m, ajustes: { ...d.ajustes, dedicacion: ded } }), [d, m, ded]);
  const cap = calcularCapacidad(dTmp);
  const alerta = Number(d.ajustes.alerta_capacidad);
  const activos = d.paquetes.filter((p) => p.estado === 'activo');

  const setPersona = (pid, cambio) => { setCp((arr) => arr.map((x) => (x.persona_id === pid ? { ...x, ...cambio } : x))); setSucio(true); };
  const setTasa = (pid, fam, v) => {
    setTs((arr) => {
      const ya = arr.find((t) => t.persona_id === pid && t.familia === fam);
      return ya ? arr.map((t) => (t === ya ? { ...t, valor: v, estimado: false } : t)) : [...arr, { persona_id: pid, familia: fam, valor: v, piezas_mes: 0, estimado: false }];
    });
    setSucio(true);
  };
  const tasaObj = (pid, fam) => ts.find((t) => t.persona_id === pid && t.familia === fam);
  // Cambiar cómo se mide una persona convierte sus valores para que la capacidad no cambie
  const cambiarUnidad = (pid, unidad) => {
    const g = m.porId[pid];
    setTs((arr) => arr.map((t) => (t.persona_id === pid ? { ...t, valor: m.aUnidad({ ...g, unidad }, m.tasa(pid, t.familia), unidad) } : t)));
    setPersona(pid, { unidad });
  };
  const UNIDADES = { dias_pieza: 'Días por pieza', por_dia: 'Piezas por día', por_semana: 'Piezas por semana' };

  const guardar = async () => {
    setGuardando(true); setMsg('');
    try {
      const quitados = d.familias.filter((f) => !fs.some((x) => x.clave === f.clave)).map((f) => f.clave);
      if (quitados.length) { const r = await supabase.from('capacidad_familias').delete().in('clave', quitados); if (r.error) throw r.error; }
      const rf = await supabase.from('capacidad_familias').upsert(fs.map(({ clave, area, nombre, orden }) => ({ clave, area, nombre: (nombre || '').trim() || 'Sin nombre', orden: orden || 0 })));
      if (rf.error) throw rf.error;
      // Solo se guarda lo que cambió en esta pantalla, para no pisar cambios hechos en otro lado
      const igual = (a, b, campos) => campos.every((k) => String(a?.[k] ?? '') === String(b?.[k] ?? ''));
      const cpCambiadas = cp.filter((x) => !igual(x, d.capPersonas.find((y) => y.persona_id === x.persona_id), ['incluir', 'productivo', 'horas_dia', 'unidad', 'notas']));
      const tsCambiadas = ts.filter((x) => !igual(x, d.tasas.find((y) => y.persona_id === x.persona_id && y.familia === x.familia), ['valor', 'estimado']) || cpCambiadas.some((c) => c.persona_id === x.persona_id));
      const r1 = !cpCambiadas.length ? { error: null } : await supabase.from('capacidad_personas').upsert(cpCambiadas.map(({ persona_id, area, incluir, productivo, notas, vacaciones, horas_dia, unidad }) => {
        const g = m.gente.find((x) => x.persona_id === persona_id);
        return { persona_id, area, incluir, productivo: Number(productivo) || 0, notas: notas || '', vacaciones: 0, horas_dia: Number(horas_dia) || 8, horas_mes: Math.round((g?.horasMesTotal || 0) * 10) / 10, unidad: unidad || 'dias_pieza' };
      }));
      if (r1.error) throw r1.error;
      const r2 = !tsCambiadas.length ? { error: null } : await supabase.from('capacidad_tasas').upsert(tsCambiadas.map(({ persona_id, familia, valor, estimado }) => ({
        persona_id, familia, valor: Number(valor) || null,
        dias_pieza: m.diasPieza(persona_id, familia) ? Math.round(m.diasPieza(persona_id, familia) * 100) / 100 : null,
        piezas_mes: Math.round(m.tasa(persona_id, familia) * 10) / 10, estimado: !!estimado,
      })));
      if (r2.error) throw r2.error;
      const r3 = await supabase.from('credito_ajustes').update({ dedicacion: ded }).eq('id', 1);
      if (r3.error) throw r3.error;
      // Las horas de cada servicio pasan a ser las reales del equipo
      const cambios = d.servicios.filter((s) => s.familia).map((s) => ({ id: s.id, h: Math.round(horasServicio(s, m) * 10) / 10 })).filter((x) => x.h > 0);
      for (const c of cambios) { const r = await supabase.from('servicios').update({ horas: c.h }).eq('id', c.id); if (r.error) throw r.error; }
      setSucio(false); setMsg('Capacidad guardada. Las horas de cada servicio en Tarifas ya son las reales del equipo.');
      recargar();
    } catch (e) { setMsg('No se pudo guardar: ' + (e.message || e)); }
    setGuardando(false);
  };

  return (
    <>
      <section className="block cap-ded">
        <h3>¿Qué parte del equipo dedicas a planes y fees?</h3>
        <div className="row-inline wrap" style={{ gap: 14 }}>
          <input type="range" min="0" max="100" step="5" value={Math.round(ded * 100)} aria-label="Porcentaje del equipo para planes" onChange={(e) => { setDed(Number(e.target.value) / 100); setSucio(true); }} style={{ flex: 1, minWidth: 220, accentColor: '#20294a' }} />
          <b style={{ fontSize: 26, minWidth: 70 }}>{pct(ded)}</b>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>El resto del tiempo queda para trabajos sueltos, ajustes y lo que no está en un plan. Los números de abajo y la revisión de cada plan usan este %.</p>
      </section>

      <section className="block cap-cal">
        <div className="row-inline wrap" style={{ gap: 10 }}>
          <h3 style={{ margin: 0 }}>Días reales de trabajo en</h3>
          <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} aria-label="Año">
            {[anioCapacidad() - 1, anioCapacidad(), anioCapacidad() + 1].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <p style={{ margin: 0 }}>
          {m.cal.entreSemana} días entre semana − {m.cal.festivos} festivos de Colombia que caen entre semana = <b>{m.cal.habiles} días hábiles</b> ({num1(m.cal.habiles / 12)} al mes en promedio).
          Las vacaciones no se descuentan: si alguien sale, esa capacidad se suple con otra persona.
        </p>
      </section>

      {AREAS_EQUIPO.map((area) => {
        const gente = m.gente.filter((g) => g.area === area);
        const fams = fs.filter((f) => f.area === area);
        const incl = gente.filter((g) => g.incluir);
        const c = cap[area];
        if (!gente.length) return null;
        return (
          <section key={area} className="block cap-area">
            <div className="cap-head row-inline wrap" style={{ justifyContent: 'space-between' }}>
              <h3>{AREAS[area].label} <small>· {incl.length} persona{incl.length === 1 ? '' : 's'} · {num1(m.areas[area].horasProd)} h de producción al mes</small></h3>
              <button type="button" className="btn btn-light btn-sm" onClick={() => setEditTipos(editTipos === area ? null : area)}>{editTipos === area ? 'Listo' : 'Cambiar tipos de pieza'}</button>
            </div>
            {editTipos === area && (
              <div className="cap-tipos">
                {fams.map((f) => (
                  <div key={f.clave} className="row-inline" style={{ gap: 8 }}>
                    <input aria-label="Nombre del tipo de pieza" value={f.nombre} placeholder="Ej.: Video de 15 seg" onChange={(e) => cambiarTipo(f.clave, e.target.value)} style={{ flex: 1 }} />
                    <button type="button" className="icon-btn" aria-label={`Quitar ${f.nombre}`} onClick={() => quitarTipo(f)}>×</button>
                  </div>
                ))}
                <button type="button" className="btn-dashed" onClick={() => agregarTipo(area)}>+ Agregar tipo de pieza</button>
                <small className="muted">Los servicios de Tarifas se asignan a estos tipos en la columna "Equivale a".</small>
              </div>
            )}

            <div className="tabla-wrap">
              <table className="tabla items cap-tabla">
                <thead>
                  <tr>
                    <th>Tipo de pieza<br /><small className="muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>debajo de cada nombre eliges cómo medirla</small></th>
                    {gente.map((g) => (
                      <th key={g.persona_id} className={g.incluir ? '' : 'cap-off'}>
                        <label className="cap-quien"><input type="checkbox" checked={g.incluir} onChange={(e) => setPersona(g.persona_id, { incluir: e.target.checked })} /> {g.nombre}</label>
                        <select className="cap-unidad" aria-label={`Cómo se mide ${g.nombre}`} value={g.unidad || 'dias_pieza'} onChange={(e) => cambiarUnidad(g.persona_id, e.target.value)}>
                          {Object.entries({ dias_pieza: 'Días x pieza', por_dia: 'Por día', por_semana: 'Por semana' }).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      </th>
                    ))}
                    <th className="cap-tot">Piezas al mes<br />equipo al 100 %</th>
                    <th className="cap-tot cap-ded-col">Piezas al mes<br />con el {pct(ded)}</th>
                    <th className="cap-tot">Horas<br />por pieza</th>
                  </tr>
                </thead>
                <tbody>
                  {fams.map((f) => {
                    const F = m.fam[f.clave];
                    return (
                      <tr key={f.clave}>
                        <td><b>{f.nombre}</b></td>
                        {gente.map((g) => {
                          const t = tasaObj(g.persona_id, f.clave);
                          return (
                            <td key={g.persona_id} className={g.incluir ? '' : 'cap-off'}>
                              <input type="number" min="0" step={g.unidad === 'por_semana' ? 1 : 0.25} aria-label={`${UNIDADES[g.unidad || 'dias_pieza']} de ${f.nombre} de ${g.nombre}`} className={t?.estimado ? 'cap-est' : ''} title={t?.estimado ? 'Valor estimado de arranque: cámbialo por el real' : ''}
                                value={t?.valor ?? t?.dias_pieza ?? ''} onChange={(e) => setTasa(g.persona_id, f.clave, e.target.value)} />
                              {m.tasa(g.persona_id, f.clave) > 0 && <small className="cap-deriv">{num1(m.tasa(g.persona_id, f.clave))} al mes</small>}
                            </td>
                          );
                        })}
                        <td className="cap-tot">{num1(F?.piezasMes)}</td>
                        <td className="cap-tot cap-ded-col"><b>{num1((F?.piezasMes || 0) * ded)}</b></td>
                        <td className="cap-tot">{F?.horasPorPieza ? `${num1(F.horasPorPieza)} h` : '—'}</td>
                      </tr>
                    );
                  })}
                  <tr className="cap-fila-config">
                    <td>Horas de trabajo al día (promedio)</td>
                    {gente.map((g) => <td key={g.persona_id} className={g.incluir ? '' : 'cap-off'}><input type="number" min="1" max="12" step="0.5" aria-label={`Horas al día de ${g.nombre}`} value={g.horas_dia ?? 8} onChange={(e) => setPersona(g.persona_id, { horas_dia: e.target.value })} /></td>)}
                    <td colSpan={3} className="muted" style={{ fontSize: 12 }}>Jornada normal: 8 h. Si varía por día, el promedio de la semana (horas de la semana ÷ 5)</td>
                  </tr>
                  <tr className="cap-fila-config">
                    <td>% de su tiempo en producción</td>
                    {gente.map((g) => <td key={g.persona_id} className={g.incluir ? '' : 'cap-off'}><input type="number" min="0" max="100" step="5" aria-label={`Porcentaje de producción de ${g.nombre}`} value={Math.round(Number(g.productivo) * 100)} onChange={(e) => setPersona(g.persona_id, { productivo: (Number(e.target.value) || 0) / 100 })} /></td>)}
                    <td colSpan={3} className="muted" style={{ fontSize: 12 }}>Sin reuniones, revisiones ni coordinación</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="cap-uso">
              <Barra ocupacion={c.ocupacion} alerta={alerta} />
              <p className="muted" style={{ margin: 0 }}>
                Los {activos.length} plan{activos.length === 1 ? '' : 'es'} activo{activos.length === 1 ? '' : 's'} piden <b>{num1(c.paquetes)} h/mes</b> de {num1(c.capacidad)} h disponibles con el {pct(ded)} ({pct(c.ocupacion)}).
              </p>
              {c.ocupacion > 1
                ? <p className="note nueva">Se pasa de la capacidad: faltan {num1(c.faltan)} h/mes, ≈ <b>{c.personasFaltan} persona{c.personasFaltan > 1 ? 's' : ''} más</b> con el mismo %.</p>
                : c.ocupacion > alerta
                  ? <p className="note nueva">Pasa del {pct(alerta)}: es momento de pensar en contratar.</p>
                  : <p className="note fee">Aún caben unos <b>{miles(c.creditosLibres)} créditos al mes</b> de {AREAS[area].label.toLowerCase()}.</p>}
            </div>
          </section>
        );
      })}
      <section className="block cap-cal">
        <h3 style={{ margin: 0 }}>Audiovisual</h3>
        <p style={{ margin: 0 }}>Mauro y los demás audiovisuales son externos: se contratan por hora o por jornada cuando hay rodaje, no tienen horas fijas de planta. Por eso no cuentan en esta capacidad: el rodaje se vende y se controla con la <b>bolsa de rodaje</b> de cada plan (medias jornadas y jornadas completas), y si un día hay dos rodajes se contrata a otro audiovisual.</p>
      </section>
      <p className="muted" style={{ fontSize: 12 }}>Debajo de cada nombre eliges cómo la mides: <b>días por pieza</b> (0,5 = medio día; se cuenta sobre su % de producción), <b>piezas por día</b> en un día normal, o <b>piezas por semana</b> (útil para quien trabaja unos días medio tiempo). El Hub lo convierte en piezas al mes con los días hábiles reales del año (una semana = 5 días hábiles). Los números en gris claro son estimados de arranque (salen de las horas que había en Tarifas); al escribir el real quedan en negro. Cada servicio de Tarifas equivale a una cantidad de estas piezas (por ejemplo, una animación de 3 minutos ≈ 3,5 animaciones de 1 minuto), y con eso se calculan sus horas reales.</p>

      {(sucio || msg) && (
        <div className="barra-guardar">
          <b>{sucio ? 'Cambios sin guardar' : msg}</b>
          {sucio && <button type="button" className="btn btn-dark" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar capacidad'}</button>}
          {!sucio && <button type="button" className="btn btn-light" onClick={() => setMsg('')}>Cerrar</button>}
        </div>
      )}
    </>
  );
}

// ---- Editor de paquete ------------------------------------------------------------------

let clave = 0;

export function PaqueteEditor() {
  const { id } = useParams();
  const nuevo = id === 'nuevo';
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [pq, setPq] = useState(null);
  const [items, setItems] = useState([]);
  const [menu, setMenu] = useState(false); // menú para elegir servicios y sus créditos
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
          setPq({ nombre: '', cliente_id: '', estado: 'borrador', creditos: 0, presupuesto: '', valor_credito: Number(datos.ajustes.valor_credito), descuento: 0, meses: 12, inicio: hoyBogota(), notas: '', ejemplo: [] });
        } else {
          const { data, error: e } = await supabase.from('paquetes').select('*').eq('id', id).single();
          if (e) throw new Error('No encontré este paquete.');
          const { data: its } = await supabase.from('paquete_items').select('*').eq('paquete_id', id).order('posicion');
          if (!vivo) return;
          setPq({ ...data, cliente_id: data.cliente_id || '', inicio: data.inicio || '', presupuesto: data.presupuesto ?? '', ejemplo: Array.isArray(data.ejemplo) ? data.ejemplo : [] });
          setItems((its || []).map((x) => ({ k: ++clave, ...x, servicio_id: x.servicio_id || '' })));
        }
      } catch (e) { if (vivo) setError(e.message || String(e)); }
    })();
    return () => { vivo = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const vc = pq ? Number(pq.valor_credito) || 1 : 1;
  const validos = items.filter((it) => it.concepto.trim());
  const desc = Number(pq?.descuento) || 0;
  const creditosPiezas = validos.reduce((t, it) => t + Number(it.cantidad) * Number(it.creditos_unidad), 0);
  // Con valor de propuesta: los créditos salen del presupuesto. Sin él: de las piezas elegidas.
  const presupuesto = Number(pq?.presupuesto) || 0;
  const porPresupuesto = presupuesto > 0;
  const creditos = porPresupuesto ? Math.floor((presupuesto / (vc * (1 - desc))) * 10) / 10 : creditosPiezas;
  const restantes = creditos - creditosPiezas;
  const lista = Math.round(creditos * vc);
  const precio = porPresupuesto ? Math.round(presupuesto) : Math.round(lista * (1 - desc));
  const valorCreditoReal = creditos > 0 ? precio / creditos : vc * (1 - desc); // lo que le sale cada crédito al cliente
  const valorDe = (cr) => Math.round(Number(cr) * valorCreditoReal);
  // Ejemplo de aplicación: líneas escritas a mano; los créditos salen del servicio elegido.
  const creditosEjemplo = (e) => {
    const it = validos.find((x) => x.concepto === e.concepto);
    if (it) return Math.round(Number(e.cantidad || 0) * (Number(e.unidades) || 1) * Number(it.creditos_unidad) * 10) / 10;
    return Number(e.creditos) || 0;
  };
  const lineasEjemplo = (lista) => (lista || []).filter((e) => Number(e.cantidad) > 0 && (e.texto || '').trim())
    .map((e) => ({ ...e, cantidad: Number(e.cantidad), unidades: Number(e.unidades) || 1, texto: e.texto.trim(), creditos: creditosEjemplo(e) }));
  const horasMes = useMemo(() => {
    const out = {};
    validos.forEach((it) => { if (it.area !== 'externo') out[it.area] = (out[it.area] || 0) + (Number(it.cantidad) * Number(it.horas_unidad)) / (Number(pq?.meses) || 12); });
    return out;
  }, [items, pq?.meses]); // eslint-disable-line react-hooks/exhaustive-deps
  const alertaHoras = d ? validos.some((it) => { const sv = d.servicios.find((x) => x.id === it.servicio_id); return sv?.familia && Math.abs(horasServicio(sv, d.modelo) - Number(it.horas_unidad)) > 0.25; }) : false;
  // Capacidad sin este paquete y con él (si ya está activo, no se cuenta dos veces).
  const capSin = d && pq ? calcularCapacidad(d, {}, nuevo ? null : id) : null;
  const capConEste = d && pq ? calcularCapacidad(d, horasMes, nuevo ? null : id) : null;

  if (error && !pq) return <div className="empty">{error}</div>;
  if (!d || !pq) return <div className="empty">Cargando…</div>;

  const servicios = d.servicios.filter((s) => s.activo && s.en_paquetes);
  const cambiarPq = (campo, valor) => { setPq((p) => ({ ...p, [campo]: valor })); setSucio(true); };
  const cambiarItem = (k, parche) => { setItems((arr) => arr.map((it) => (it.k === k ? { ...it, ...parche } : it))); setSucio(true); };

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
    if (!(creditosPiezas > 0) && !porPresupuesto) { setError('Pon cantidades a las piezas o escribe el valor de la propuesta.'); return; }
    if (!(creditos > 0)) { setError('El paquete quedó sin créditos.'); return; }
    setGuardando(true); setError('');
    try {
      const campos = {
        nombre: pq.nombre.trim(), cliente_id: pq.cliente_id || null, estado, creditos, presupuesto: porPresupuesto ? presupuesto : null, valor_credito: vc,
        descuento: Number(pq.descuento) || 0, precio, meses: Number(pq.meses) || 12, inicio: pq.inicio || null, notas: pq.notas || '',
        ahorro_etiqueta: (pq.ahorro_etiqueta || '').trim(),
        rodaje_medias: Number(pq.rodaje_medias) || 0, rodaje_completas: Number(pq.rodaje_completas) || 0, rodaje_horas: Number(pq.rodaje_horas) || 0, rodaje_tope_meses: Number(pq.rodaje_tope_meses ?? 3) || 0,
        ejemplo: lineasEjemplo(pq.ejemplo).map(({ cantidad, texto, concepto, unidades, creditos: c }) => ({ cantidad, texto, concepto, unidades, creditos: c })),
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
        paquete_id: pid, posicion: i, servicio_id: it.servicio_id || null, concepto: it.concepto.trim(), descripcion: (it.descripcion || '').trim(),
        cantidad: Math.max(0, Number(it.cantidad) || 0), creditos_unidad: Number(it.creditos_unidad) || 0, horas_unidad: Number(it.horas_unidad) || 0, area: it.area || 'diseno',
        precio_antes: Number(it.precio_antes) > 0 ? Math.round(Number(it.precio_antes)) : null,
      })));
      if (ei) throw ei;
      if (viejos?.length) await supabase.from('paquete_items').delete().in('id', viejos.map((v) => v.id));
      setSucio(false);
      setPq((p) => ({ ...p, estado, creditos }));
      setAviso(estado === 'activo' && pq.estado !== 'activo' ? 'Paquete activado: ya cuenta en la capacidad del equipo.' : 'Paquete guardado.');
      if (nuevo) navigate(`/creditos/${pid}`, { replace: true });
      else setD(await cargarDatos());
    } catch (e) { setError('No se pudo guardar: ' + (e.message || e)); } finally { setGuardando(false); }
  };

  // PDF de un solo plan con el formato de la cotización
  const armarPdfPlan = async () => {
    const [{ generarPlanCreditosPdf }, { cargarLogo, cargarMarca, cargarOlocoin }, aj] = await Promise.all([
      import('../lib/planCreditosPdf.js'), import('../lib/cotizacionPdf.js'), supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
    ]);
    const [logo, marca, olocoin] = await Promise.all([cargarLogo().catch(() => null), cargarMarca().catch(() => null), cargarOlocoin().catch(() => null)]);
    return generarPlanCreditosPdf({ pq: { ...pq, creditos, precio, presupuesto: porPresupuesto ? presupuesto : null, valor_credito: vc }, items: validos, cliente, ajCot: aj.data || {}, logo, marca, olocoin, servicios: d.servicios, tarifasRodaje: d.ajustes.rodaje });
  };
  const verPdfPlan = async () => {
    const ventana = window.open('', '_blank');
    try {
      const { doc, nombre } = await armarPdfPlan();
      if (ventana) ventana.location.href = URL.createObjectURL(doc.output('blob'));
      else doc.save(nombre);
    } catch (e) { if (ventana) ventana.close(); setError('No se pudo armar el PDF: ' + (e.message || e)); }
  };
  const descargarPdfPlan = async () => {
    try { const { doc, nombre } = await armarPdfPlan(); doc.save(nombre); } catch (e) { setError('No se pudo armar el PDF: ' + (e.message || e)); }
  };

  // Paquete suelto → propuesta con este paquete como primera opción, para sumar otros planes y compararlos.
  const compararPlanes = async () => {
    if (sucio) await guardar();
    setGuardando(true); setError('');
    const r = await supabase.from('propuestas_creditos').insert({ titulo: pq.nombre.trim(), cliente_id: pq.cliente_id || null }).select('id').single();
    if (r.error) { setGuardando(false); setError('No se pudo crear la propuesta: ' + r.error.message); return; }
    const u = await supabase.from('paquetes').update({ propuesta_id: r.data.id, orden: 0 }).eq('id', id);
    setGuardando(false);
    if (u.error) { setError('No se pudo agregar el paquete a la propuesta: ' + u.error.message); return; }
    navigate(`/creditos/propuesta/${r.data.id}`);
  };

  const borrar = async () => {
    if (nuevo) { navigate('/creditos'); return; }
    setGuardando(true);
    const { error: e } = await supabase.from('paquetes').delete().eq('id', id);
    if (e) { setError(e.message); setGuardando(false); return; }
    navigate('/creditos');
  };

  const cliente = d.clientes.find((c) => c.id === pq.cliente_id)?.nombre || '';
  const baseEq = porPresupuesto ? Math.max(0, restantes) : creditos; // lo que aún se puede pedir
  // Si ya escogiste piezas, las equivalencias usan solo esas (con los créditos de este paquete); si no, todo el catálogo.
  const elegidas = [];
  validos.forEach((it) => { if (Number(it.creditos_unidad) > 0 && !elegidas.some((e) => e.s.nombre === it.concepto)) elegidas.push({ s: { id: it.k, nombre: it.concepto, descripcion: it.descripcion || '' }, cr: Number(it.creditos_unidad) }); });
  const catalogo = elegidas.length ? elegidas : servicios.map((s) => ({ s, cr: creditosDe(s, vc) }));
  const equivalencias = catalogo.filter((x) => x.cr > 0 && x.cr <= baseEq).slice(0, 12);
  const conCantidad = validos.filter((it) => Number(it.cantidad) > 0);
  const eqHoja = catalogo.filter((x) => x.cr > 0 && x.cr <= creditos).slice(0, 12);
  // Ejemplo combinado con los servicios que se están cotizando (si no hay, con los primeros del catálogo)
  const mezcla = mezclaEjemplo(baseEq, catalogo.map(({ s, cr }) => ({ concepto: s.nombre, creditos_unidad: cr })).slice(0, elegidas.length ? 6 : 4));
  const usarMezcla = () => cambiarPq('ejemplo', mezcla.map((m) => ({ cantidad: m.cantidad, texto: m.concepto, concepto: validos.some((it) => it.concepto === m.concepto) ? m.concepto : '', unidades: 1, creditos: validos.some((it) => it.concepto === m.concepto) ? '' : m.creditos })));
  const actualizarTarifas = () => {
    setItems((arr) => arr.map((it) => {
      const sv = servicios.find((x) => x.id === it.servicio_id);
      return sv ? { ...it, concepto: sv.nombre || it.concepto, creditos_unidad: creditosDe(sv, vc), horas_unidad: Math.round(horasServicio(sv, d.modelo) * 10) / 10, area: sv.area || 'diseno', descripcion: sv.descripcion || it.descripcion || '' } : it;
    }));
    setSucio(true);
  };
  const alerta = Number(d.ajustes.alerta_capacidad);
  const fin = pq.inicio ? (() => { const f = new Date(pq.inicio + 'T12:00:00'); f.setMonth(f.getMonth() + (Number(pq.meses) || 12)); f.setDate(f.getDate() - 1); return f.toISOString().slice(0, 10); })() : '';

  return (
    <>
      <header className="page-head no-print">
        <div>
          <span className="eyebrow">{pq.propuesta_id ? <Link to={`/creditos/propuesta/${pq.propuesta_id}`}>← Volver a la propuesta</Link> : <Link to="/creditos">← Créditos</Link>}</span>
          <h1>{nuevo ? 'Nuevo paquete' : pq.nombre || 'Paquete'}</h1>
          <p>Escribe el valor de la propuesta para ver cuántos créditos le alcanzan, o elige las piezas y el precio sale solo. Todo se actualiza al momento.</p>
        </div>
        <div className="row-inline wrap">
          {!nuevo && <span className={'chip est-pq-' + pq.estado}>{ETIQUETA[pq.estado]}</span>}
          {!nuevo && !pq.propuesta_id && <button type="button" className="btn btn-light" disabled={guardando} onClick={compararPlanes}>+ Agregar otro plan para comparar</button>}
          {!nuevo && pq.propuesta_id && <Link className="btn btn-light" to={`/creditos/propuesta/${pq.propuesta_id}`}>Ver la propuesta con todos los planes</Link>}
          <button type="button" className="btn btn-light" onClick={verPdfPlan} disabled={nuevo || sucio} title={nuevo || sucio ? 'Guarda primero' : ''}>Ver PDF del plan</button>
          <button type="button" className="btn btn-light" onClick={descargarPdfPlan} disabled={nuevo || sucio} title={nuevo || sucio ? 'Guarda primero' : ''}>Descargar PDF</button>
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
        <h3>Valor de la propuesta <small>· opcional</small></h3>
        <div className="grid3">
          <label className="field">Valor de la propuesta (COP, sin IVA)<DineroInput value={pq.presupuesto} placeholder="Ej.: 10.000.000" onChange={(v) => cambiarPq('presupuesto', v)} /></label>
          <label className="field">Valor del crédito<DineroInput value={pq.valor_credito} onChange={(v) => cambiarPq('valor_credito', v)} /></label>
          <label className="field">Descuento (%)<input type="number" min="0" max="90" step="1" value={Math.round(desc * 100)} onChange={(e) => cambiarPq('descuento', Number(e.target.value) / 100)} /></label>
        </div>
        {porPresupuesto ? (
          <div className="presupuesto-res">
            <div><small>Créditos disponibles</small><b>{num1(creditos)}</b></div>
            <div><small>Usados en las piezas</small><b>{num1(creditosPiezas)}</b></div>
            <div className={restantes < 0 ? 'neg' : ''}><small>{restantes < 0 ? 'Te pasaste por' : 'Quedan libres'}</small><b>{num1(Math.abs(restantes))}</b></div>
          </div>
        ) : (
          <p className="muted">Si escribes un valor, te digo cuántos créditos le alcanzan al cliente ({cop(vc)} por crédito{desc > 0 ? `, con ${pct(desc)} de descuento` : ''}) y cuántos le quedan mientras agregas piezas. Si lo dejas vacío, el precio sale de las piezas que elijas.</p>
        )}
      </section>

      <section className="block no-print">
        <div className="row-inline between wrap">
          <h3>Servicios del paquete</h3>
          <div className="row-inline wrap">
            {validos.some((it) => it.servicio_id) && <button type="button" className="btn btn-light btn-sm" onClick={actualizarTarifas}>Traer créditos y horas de Tarifas</button>}
            <button type="button" className="btn btn-dark btn-sm" onClick={() => setMenu(true)}>Elegir servicios</button>
          </div>
        </div>
        {!validos.length ? (
          <div className="empty">Aún no hay servicios. Dale <b>Elegir servicios</b>, marca los que le interesan al cliente y ponle a cada uno cuántos créditos consume.</div>
        ) : (
          <div className="tabla-wrap">
            <table className="tabla items tabla-pq">
              <thead><tr>
                <th>Servicio</th><th className="num">Créditos c/u</th><th className="num">Valor c/u</th>
                {porPresupuesto && <th className="num">Le alcanza para</th>}
                <th className="num">Horas equipo c/u</th><th className="num">Cantidad <small>(opcional)</small></th><th className="num">Créditos</th><th className="num">Valor total</th><th className="num">Horas total</th><th aria-label="Quitar" />
              </tr></thead>
              <tbody>
                {validos.map((it) => {
                  const cant = Number(it.cantidad) || 0;
                  const cr = Number(it.creditos_unidad) || 0;
                  return (
                    <tr key={it.k}>
                      <td className="td-servicio">
                        <b>{it.concepto}</b>
                        <textarea rows={2} className="desc-input" aria-label={`Descripción de ${it.concepto}`} placeholder="Descripción para el cliente (opcional)" value={it.descripcion || ''} onChange={(e) => cambiarItem(it.k, { descripcion: e.target.value })} />
                      </td>
                      <td className="num"><input type="number" min="0" step="0.1" aria-label={`Créditos de ${it.concepto}`} value={it.creditos_unidad} onChange={(e) => cambiarItem(it.k, { creditos_unidad: e.target.value })} /></td>
                      <td className="num">{cop(valorDe(cr))}</td>
                      {porPresupuesto && <td className="num">{cr > 0 ? `${miles(Math.floor(creditos / cr))}` : '—'}</td>}
                      <td className="num">{it.area === 'externo' ? <span className="muted">externo</span> : <input type="number" min="0" step="0.5" aria-label={`Horas del equipo de ${it.concepto}`} value={it.horas_unidad} onChange={(e) => cambiarItem(it.k, { horas_unidad: e.target.value })} />}</td>
                      <td className="num"><input type="number" min="0" step="0.5" placeholder="—" aria-label={`Cantidad de ${it.concepto}`} value={cant || ''} onChange={(e) => cambiarItem(it.k, { cantidad: e.target.value })} /></td>
                      <td className="num"><b>{cant ? num1(cant * cr) : '—'}</b></td>
                      <td className="num"><b>{cant ? cop(valorDe(cant * cr)) : '—'}</b></td>
                      <td className="num">{it.area === 'externo' ? <span className="muted">externo</span> : cant ? `${num1(cant * Number(it.horas_unidad))} h` : '—'}</td>
                      <td><button type="button" className="icon-btn danger" aria-label={`Quitar ${it.concepto}`} onClick={() => { setItems((a) => a.filter((x) => x.k !== it.k)); setSucio(true); }}>×</button></td>
                    </tr>
                  );
                })}
              </tbody>
              {creditosPiezas > 0 && (
                <tfoot>
                  <tr className="fila-total">
                    <td>Total con cantidades</td>
                    <td /><td />
                    {porPresupuesto && <td />}
                    <td />
                    <td className="num">{num1(validos.reduce((t, it) => t + (Number(it.cantidad) || 0), 0))}</td>
                    <td className="num">{num1(creditosPiezas)}</td>
                    <td className="num">{cop(valorDe(creditosPiezas))}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        <p className="muted">Los créditos y las horas que pongas aquí aplican solo a este cliente (las horas sirven para calcular si le cabe al equipo). La cantidad es opcional: déjala vacía si el cliente puede pedir lo que quiera del menú con sus créditos.</p>
      </section>
      {menu && (
        <MenuServicios
          servicios={servicios} vc={vc} valorDe={valorDe} items={validos}
          alCrear={(sv) => setD((x) => ({ ...x, servicios: [...x.servicios.filter((y) => y.id !== sv.id), sv] }))}
          cerrar={() => setMenu(false)}
          aplicar={(elegidos) => {
            setItems((actual) => elegidos.map(({ s: sv, cr }) => {
              const ya = actual.find((it) => it.servicio_id === sv.id);
              return ya ? { ...ya, creditos_unidad: cr } : { k: ++clave, servicio_id: sv.id, concepto: sv.nombre, descripcion: sv.descripcion || '', cantidad: 0, creditos_unidad: cr, horas_unidad: Math.round(horasServicio(sv, d.modelo) * 10) / 10, area: sv.area || 'diseno' };
            }).concat(actual.filter((it) => !it.servicio_id)));
            setSucio(true); setMenu(false);
          }}
        />
      )}

      <section className="block no-print">
        <div className="totales">
          <span />
          <dl>
            <div><dt>Créditos de las piezas</dt><dd>{num1(creditosPiezas)}</dd></div>
            {porPresupuesto && <div><dt>{restantes < 0 ? 'Faltan créditos para las piezas' : 'Créditos libres para otras piezas'}</dt><dd>{num1(Math.abs(restantes))}</dd></div>}
            <div><dt>Créditos del paquete</dt><dd>{num1(creditos)}</dd></div>
            <div><dt>Valor de lista ({num1(creditos)} × {cop(vc)})</dt><dd>{cop(lista)}</dd></div>
            {desc > 0 && <div><dt>Descuento {pct(desc)}</dt><dd>− {cop(lista - precio)}</dd></div>}
            <div className="gran"><dt>Precio del paquete (sin IVA)</dt><dd>{cop(precio)}</dd></div>
            <div><dt>Cada crédito le sale a</dt><dd>{cop(creditos ? precio / creditos : 0)}</dd></div>
          </dl>
        </div>
        {validos.length > 0 && (
          <section className="block comparar-editor">
            <h3>Dónde está el ahorro <small>· en el PDF sale el ahorro total del plan frente a pedir todo por separado</small></h3>
            <label className="field" style={{ maxWidth: 360 }}>Comparar contra
              <input value={pq.ahorro_etiqueta || ''} placeholder="Tarifa suelta" onChange={(e) => cambiarPq('ahorro_etiqueta', e.target.value)} />
            </label>
            <div className="tabla-wrap">
              <table className="tabla items">
                <thead><tr><th>Servicio</th><th className="num">{pq.ahorro_etiqueta || 'Tarifa suelta'} (c/u)</th><th className="num">En este plan (c/u)</th><th className="num">Ahorro</th></tr></thead>
                <tbody>
                  {validos.map((it) => {
                    const sv = d.servicios.find((x) => x.id === it.servicio_id);
                    const base = Number(it.precio_antes) > 0 ? Number(it.precio_antes) : Number(sv?.valor) || 0;
                    const plan = valorDe(Number(it.creditos_unidad) || 0);
                    const dif = base > 0 ? (base - plan) / base : 0;
                    return (
                      <tr key={it.k}>
                        <td>{it.concepto}</td>
                        <td className="num"><DineroInput ariaLabel={`Precio anterior de ${it.concepto}`} value={it.precio_antes ?? ''} placeholder={sv?.valor ? miles(sv.valor) : 'Precio anterior'} onChange={(v) => cambiarItem(it.k, { precio_antes: v })} /></td>
                        <td className="num">{cop(plan)}</td>
                        <td className="num" style={{ color: dif > 0 ? '#4d6407' : dif < 0 ? 'var(--danger)' : 'inherit', fontWeight: 700 }}>{base > 0 ? `${dif >= 0 ? '−' : '+'}${Math.abs(Math.round(dif * 100))} %` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>Si dejas el precio anterior vacío, se compara con la tarifa suelta de Tarifas. Por ejemplo, para comparar con el fee 2026, escribe "Fee 2026" y el valor que tenía cada pieza en ese fee. Las piezas que salgan más caras (en rojo) no aparecen en la página de ahorro del PDF.</p>
          </section>
        )}

        {(() => {
          const b = bolsaRodaje({ ...pq, valor_credito: vc }, d.ajustes.rodaje);
          return (
            <section className="block rodaje-editor">
              <h3>Bolsa de producción audiovisual <small>· aparte de los créditos del fee: se cobra mes a mes y lo no usado pasa al mes siguiente</small></h3>
              <div className="row-inline wrap" style={{ gap: 10 }}>
                <label className="field" style={{ width: 170 }}>Medias jornadas (4 h)<input type="number" min="0" step="1" value={pq.rodaje_medias ?? 0} onChange={(e) => cambiarPq('rodaje_medias', e.target.value)} /></label>
                <label className="field" style={{ width: 170 }}>Jornadas completas (8 h)<input type="number" min="0" step="1" value={pq.rodaje_completas ?? 0} onChange={(e) => cambiarPq('rodaje_completas', e.target.value)} /></label>
                <label className="field" style={{ width: 170 }}>Horas sueltas<input type="number" min="0" step="1" value={pq.rodaje_horas ?? 0} onChange={(e) => cambiarPq('rodaje_horas', e.target.value)} /></label>
                <label className="field" style={{ width: 200 }}>Saldo acumulable hasta (meses)<input type="number" min="0" max="12" step="1" value={pq.rodaje_tope_meses ?? 3} onChange={(e) => cambiarPq('rodaje_tope_meses', e.target.value)} /></label>
              </div>
              {b.valor > 0 ? (
                <div className="rodaje-res">
                  <div><small>Valor de la bolsa</small><b>{cop(b.valor)}</b><small>{cop(Math.round(b.cuota))} al mes · {b.horas} h de rodaje</small></div>
                  <div><small>Ahorro frente a tarifa normal</small><b>{cop(b.ahorroNormal)}</b><small>{pct(b.valorNormal ? b.ahorroNormal / b.valorNormal : 0)} menos</small></div>
                  <div><small>Ahorro frente a horas sueltas</small><b>{cop(b.ahorroHoras)}</b><small>{b.horas} h × {cop(b.t.hora)} = {cop(b.valorHoras)}</small></div>
                </div>
              ) : <p className="muted" style={{ margin: 0 }}>Sin bolsa de rodaje. Si el cliente graba, recomiéndale medias jornadas: rinden más que las horas sueltas.</p>}
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Precios en bolsa: media jornada {cop(b.t.media_plan)} ({cop(b.t.media_plan / 4)}/h) · completa {cop(b.t.completa_plan)} ({cop(b.t.completa_plan / 8)}/h) · hora suelta {cop(b.t.hora_plan)} (fuera del plan {cop(b.t.hora)}). En créditos: media jornada {num1(b.cr.media)}, completa {num1(b.cr.completa)}, hora suelta {num1(b.cr.hora)}. Se cambian en Tarifas en créditos.
              </p>
            </section>
          );
        })()}

        <div className="ejemplo-editor">
          <h3>Ejemplo de lo que puede obtener con sus créditos <small>· sale en el PDF del plan. Si lo dejas vacío, se arma solo: con las cantidades de las piezas o, si no tienen cantidad, repartiendo los créditos entre los servicios cotizados.</small></h3>
          {(pq.ejemplo || []).length > 0 && (
            <div className="tabla-wrap"><table className="tabla items ejemplo-tabla">
              <thead><tr><th>Cantidad</th><th>Texto para el cliente</th><th>Servicio</th><th>Unidades c/u</th><th>Créditos</th><th /></tr></thead>
              <tbody>
                {pq.ejemplo.map((e, i) => {
                  const cambiarEj = (cambio) => cambiarPq('ejemplo', pq.ejemplo.map((x, j) => (j === i ? { ...x, ...cambio } : x)));
                  const ligado = validos.some((x) => x.concepto === e.concepto);
                  const it = validos.find((x) => x.concepto === e.concepto);
                  return (
                    <tr key={i}>
                      <td><input type="number" min="0" step="any" aria-label={`Cantidad del ejemplo ${i + 1}`} style={{ width: 70 }} value={e.cantidad ?? ''} onChange={(ev) => cambiarEj({ cantidad: ev.target.value })} /></td>
                      <td><input type="text" aria-label={`Texto del ejemplo ${i + 1}`} placeholder="Ej.: animaciones de 3 minutos con locución I.A." value={e.texto || ''} onChange={(ev) => cambiarEj({ texto: ev.target.value })} style={{ width: '100%' }} /></td>
                      <td>
                        <select aria-label={`Servicio del ejemplo ${i + 1}`} value={ligado ? e.concepto : ''} onChange={(ev) => cambiarEj({ concepto: ev.target.value })}>
                          <option value="">— Escribir créditos —</option>
                          {validos.map((x) => <option key={x.k} value={x.concepto}>{x.concepto} ({num1(x.creditos_unidad)} cr.)</option>)}
                        </select>
                      </td>
                      <td>{ligado
                        ? <input type="number" min="0" step="any" aria-label={`Unidades del ejemplo ${i + 1}`} title={`Cuántas unidades de "${it.concepto}" lleva cada una. Ej.: una animación de 3 minutos = 3`} style={{ width: 70 }} value={e.unidades ?? 1} onChange={(ev) => cambiarEj({ unidades: ev.target.value })} />
                        : <span className="muted">—</span>}</td>
                      <td>{ligado
                        ? <strong>{num1(creditosEjemplo(e))}</strong>
                        : <input type="number" min="0" step="any" aria-label={`Créditos del ejemplo ${i + 1}`} style={{ width: 80 }} value={e.creditos ?? ''} onChange={(ev) => cambiarEj({ creditos: ev.target.value })} />}</td>
                      <td><button type="button" className="btn btn-light btn-sm" aria-label={`Quitar ejemplo ${i + 1}`} onClick={() => cambiarPq('ejemplo', pq.ejemplo.filter((_, j) => j !== i))}>Quitar</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {(pq.ejemplo || []).length > 0 && (() => {
            const usados = lineasEjemplo(pq.ejemplo).reduce((t, e) => t + e.creditos, 0);
            return <p className="muted" style={{ margin: '6px 0' }}>El ejemplo usa {num1(usados)} de {num1(creditos)} créditos{usados > creditos + 0.05 ? ' — se pasa del plan, revisa las cantidades.' : '.'}</p>;
          })()}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '6px 0 14px' }}>
            <button type="button" className="btn btn-light" onClick={() => cambiarPq('ejemplo', [...(pq.ejemplo || []), { cantidad: '', texto: '', concepto: validos[0]?.concepto || '', unidades: 1, creditos: '' }])}>+ Agregar línea al ejemplo</button>
            {mezcla.length > 0 && <button type="button" className="btn btn-light" onClick={usarMezcla}>{(pq.ejemplo || []).length ? 'Reemplazar por un ejemplo combinado' : 'Armar ejemplo combinado'}</button>}
            {!(pq.ejemplo || []).length && validos.some((it) => Number(it.cantidad) > 0) && (
              <button type="button" className="btn btn-light" onClick={() => cambiarPq('ejemplo', validos.filter((it) => Number(it.cantidad) > 0).map((it) => ({ cantidad: Number(it.cantidad), texto: it.concepto, concepto: it.concepto, unidades: 1, creditos: '' })))}>Empezar desde las piezas del paquete</button>
            )}
          </div>
        </div>
        <label className="field">Notas para el cliente (salen en el PDF)<textarea rows={3} value={pq.notas} onChange={(e) => cambiarPq('notas', e.target.value)} placeholder="Ej.: Los créditos no usados no se acumulan al siguiente periodo." /></label>
      </section>

      <section className="block no-print">
        <h3>¿Le cabe al equipo? <small>· con el {pct(d.ajustes.dedicacion ?? 0.5)} del equipo para planes · <Link to="/creditos?tab=capacidad">ajustar capacidad</Link></small></h3>
        {alertaHoras && <p className="note nueva" style={{ margin: 0 }}>Algunas piezas tienen horas distintas a las de la capacidad real del equipo. Toca “Traer créditos y horas de Tarifas” para actualizarlas.</p>}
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
                    ? <p className="note nueva">No cabe con el {pct(con.dedicacion)} del equipo: quedaría al {pct(con.ocupacion)}. Faltan unas {num1(con.usado - con.capacidad)} h/mes, ≈ {con.personasFaltan} persona{con.personasFaltan > 1 ? 's' : ''} más.</p>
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
          <h3>{porPresupuesto ? `Con los ${num1(baseEq)} créditos libres podría pedir, por ejemplo` : `Con ${num1(creditos)} créditos el cliente podría pedir, por ejemplo`}</h3>
          {mezcla.length > 0 && (
            <div className="equivalencias mezcla">
              {mezcla.map((m, i) => <span key={m.concepto}>{i > 0 && <i className="mas">+</i>}<b>{miles(m.cantidad)}</b> {m.concepto}</span>)}
            </div>
          )}
          <p className="muted" style={{ margin: '8px 0 4px', fontSize: 12.5 }}>O todo en un solo formato:</p>
          <div className="equivalencias solo">
            {equivalencias.map(({ s, cr }) => <span key={s.id}><b>{miles(Math.floor(baseEq / cr))}</b> {s.nombre}</span>)}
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
          <b>{num1(creditos)} créditos</b> · vigencia de {pq.meses} {Number(pq.meses) === 1 ? 'mes' : 'meses'}
          {pq.inicio ? ` (del ${fechaLarga(pq.inicio)} al ${fechaLarga(fin)})` : ''}
        </p>
        {conCantidad.length > 0 && <h3>Piezas incluidas</h3>}
        {conCantidad.length > 0 && <table className="tabla">
          <thead><tr><th>Pieza</th><th className="num">Cantidad</th><th className="num">Créditos c/u</th><th className="num">Créditos</th><th className="num">Valor c/u</th><th className="num">Valor total</th></tr></thead>
          <tbody>{conCantidad.map((it) => <tr key={it.k}><td><b>{it.concepto}</b>{it.descripcion && <div className="hoja-desc">{it.descripcion}</div>}</td><td className="num">{num1(it.cantidad)}</td><td className="num">{num1(it.creditos_unidad)}</td><td className="num">{num1(Number(it.cantidad) * Number(it.creditos_unidad))}</td><td className="num">{cop(valorDe(it.creditos_unidad))}</td><td className="num">{cop(valorDe(Number(it.cantidad) * Number(it.creditos_unidad)))}</td></tr>)}</tbody>
        </table>}
        {porPresupuesto && restantes > 0 && <p style={{ margin: '8px 0 0' }}>Además de estas piezas, te quedan <b>{num1(restantes)} créditos</b> libres para lo que necesites.</p>}
        <dl className="hoja-tot" style={{ marginTop: 16 }}>
          <div><dt>Total créditos</dt><dd>{num1(creditos)}</dd></div>
          <div className="gran"><dt>Inversión (más IVA)</dt><dd>{cop(precio)}</dd></div>
        </dl>
        {eqHoja.length > 0 && (
          <>
            <h3 style={{ marginTop: 20 }}>Cómo puedes usar tus créditos</h3>
            <p style={{ margin: '0 0 8px' }}>Los créditos se descuentan según la pieza que pidas. Como referencia, con {num1(creditos)} créditos puedes pedir:</p>
            <table className="tabla">
              <thead><tr><th>Pieza</th><th className="num">Créditos c/u</th><th className="num">Valor c/u</th><th className="num">Hasta</th></tr></thead>
              <tbody>{eqHoja.map(({ s, cr }) => <tr key={s.id}><td><b>{s.nombre}</b>{s.descripcion && <div className="hoja-desc">{s.descripcion}</div>}</td><td className="num">{num1(cr)}</td><td className="num">{cop(valorDe(cr))}</td><td className="num">{miles(Math.floor(creditos / cr))}</td></tr>)}</tbody>
            </table>
          </>
        )}
        {pq.notas && <p style={{ marginTop: 16, whiteSpace: 'pre-line' }}>{pq.notas}</p>}
      </div>
      {aviso && <div className="toast no-print" role="status">{aviso}</div>}
    </>
  );
}

// Menú para escoger los servicios del paquete y cuántos créditos consume cada uno para este cliente.
function MenuServicios({ servicios, vc, valorDe, items, aplicar, cerrar, alCrear }) {
  const [buscar, setBuscar] = useState('');
  const [nuevo, setNuevo] = useState(null); // formulario de servicio nuevo; null = cerrado
  const [creando, setCreando] = useState(false);
  const [errorNuevo, setErrorNuevo] = useState('');
  const crear = async () => {
    const nombre = (nuevo.nombre || '').trim().replace(/\s+/g, ' ');
    const cr = Number(nuevo.creditos) || 0;
    if (!nombre) { setErrorNuevo('Escribe el nombre del servicio.'); return; }
    if (!(cr > 0)) { setErrorNuevo('Ponle cuántos créditos consume.'); return; }
    setCreando(true); setErrorNuevo('');
    const campos = {
      nombre, valor: nuevo.valor === '' || nuevo.valor === null ? Math.round(cr * vc) : Math.round(Number(nuevo.valor) || 0),
      creditos: cr, horas: Number(nuevo.horas) || 0, area: nuevo.area, en_paquetes: true, activo: true, descripcion: (nuevo.descripcion || '').trim(),
    };
    const { data: todos } = await supabase.from('servicios').select('id, nombre, posicion');
    const existe = (todos || []).find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
    const r = existe
      ? await supabase.from('servicios').update(campos).eq('id', existe.id).select('*').single()
      : await supabase.from('servicios').insert({ ...campos, posicion: Math.max(0, ...(todos || []).map((x) => x.posicion || 0)) + 1 }).select('*').single();
    setCreando(false);
    if (r.error) { setErrorNuevo('No se pudo crear: ' + r.error.message); return; }
    alCrear(r.data);
    setSel((m) => ({ ...m, [r.data.id]: String(cr) }));
    setNuevo(null);
  };
  const [sel, setSel] = useState(() => {
    const m = {};
    items.forEach((it) => { if (it.servicio_id) m[it.servicio_id] = String(it.creditos_unidad); });
    return m;
  });
  const marcar = (sv, on) => setSel((m) => { const n = { ...m }; if (on) n[sv.id] = String(creditosDe(sv, vc)); else delete n[sv.id]; return n; });
  const visibles = servicios.filter((sv) => sv.nombre.toLowerCase().includes(buscar.toLowerCase()));
  const cuantos = Object.keys(sel).length;
  const listo = () => aplicar(servicios.filter((sv) => sv.id in sel).map((sv) => ({ s: sv, cr: Number(sel[sv.id]) || 0 })));
  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="modal menu-servicios" role="dialog" aria-modal="true" aria-label="Elegir servicios del paquete">
        <div className="modal-head"><h2 style={{ flex: 1 }}>Elegir servicios</h2><button type="button" className="icon-btn" onClick={cerrar} aria-label="Cerrar">×</button></div>
        <p className="muted">Marca los servicios que le interesan al cliente y escribe cuántos créditos consume cada uno para él.</p>
        <input className="menu-buscar" aria-label="Buscar servicio" placeholder="Buscar servicio…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        <div className="menu-lista">
          {CATEGORIAS.map(([area, catLabel]) => {
            const deArea = visibles.filter((sv) => categoriaDe(sv) === area);
            if (!deArea.length) return null;
            return (
              <div key={area}>
                <h3 className="ini-sub">{catLabel}</h3>
                {deArea.map((sv) => {
                  const on = sv.id in sel;
                  return (
                    <div key={sv.id} className={'menu-fila' + (on ? ' on' : '')}>
                      <label className="check menu-nombre"><input type="checkbox" checked={on} onChange={(e) => marcar(sv, e.target.checked)} /> <span>{sv.nombre}{sv.descripcion && <small>{sv.descripcion}</small>}</span></label>
                      {on ? (
                        <span className="menu-cr">
                          <input type="number" min="0" step="0.1" aria-label={`Créditos de ${sv.nombre}`} value={sel[sv.id]} onChange={(e) => setSel((m) => ({ ...m, [sv.id]: e.target.value }))} />
                          <small>créditos · {cop(valorDe(Number(sel[sv.id]) || 0))}</small>
                        </span>
                      ) : <small className="muted">{num1(creditosDe(sv, vc))} cr en Tarifas</small>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        {nuevo === null ? (
          <button type="button" className="btn-dashed" onClick={() => { setNuevo({ nombre: buscar, creditos: '', area: 'diseno', horas: '', valor: '', descripcion: '' }); setErrorNuevo(''); }}>+ Crear servicio nuevo</button>
        ) : (
          <div className="menu-nuevo">
            <h3 className="ini-sub">Servicio nuevo</h3>
            <div className="menu-nuevo-campos">
              <label className="field">Nombre<input autoFocus value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Ej.: Video vertical 15 seg" /></label>
              <label className="field">Créditos<input type="number" min="0" step="0.1" value={nuevo.creditos} onChange={(e) => setNuevo({ ...nuevo, creditos: e.target.value })} /></label>
              <label className="field">Área
                <select value={nuevo.area} onChange={(e) => setNuevo({ ...nuevo, area: e.target.value })}>
                  {Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{k === 'externo' ? 'Externo' : a.label}</option>)}
                </select>
              </label>
              <label className="field">Horas del equipo<input type="number" min="0" step="0.5" value={nuevo.horas} disabled={nuevo.area === 'externo'} onChange={(e) => setNuevo({ ...nuevo, horas: e.target.value })} placeholder="Ej.: 3" /></label>
              <label className="field">Valor en tarifas (opcional)<DineroInput value={nuevo.valor} placeholder={miles(Math.round((Number(nuevo.creditos) || 0) * vc))} onChange={(v) => setNuevo({ ...nuevo, valor: v })} /></label>
            </div>
            <label className="field">Descripción para el cliente (opcional)<textarea rows={2} value={nuevo.descripcion} onChange={(e) => setNuevo({ ...nuevo, descripcion: e.target.value })} placeholder="Qué incluye, formatos, rondas de cambios…" /></label>
            <p className="muted">Queda guardado en tus tarifas: lo puedes usar en otros paquetes y en Cotizaciones. Si dejas vacío el valor, se usa créditos × {cop(vc)}.</p>
            {errorNuevo && <div className="alert" role="alert">{errorNuevo}</div>}
            <div className="row-inline">
              <button type="button" className="btn btn-dark btn-sm" disabled={creando} onClick={crear}>{creando ? 'Creando…' : 'Crear y elegir'}</button>
              <button type="button" className="btn btn-light btn-sm" onClick={() => setNuevo(null)}>Cancelar</button>
            </div>
          </div>
        )}
        <div className="actions">
          <span className="muted">{cuantos} {cuantos === 1 ? 'servicio elegido' : 'servicios elegidos'}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-light" onClick={cerrar}>Cancelar</button>
          <button type="button" className="btn btn-dark" onClick={listo}>Usar estos servicios</button>
        </div>
      </div>
    </div>
  );
}

// ---- Propuesta: varias opciones de paquete para un cliente, con PDF comparativo -------------

export function PropuestaEditor() {
  const { id } = useParams();
  const nueva = id === 'nueva';
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [opciones, setOpciones] = useState([]);
  const [sueltos, setSueltos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [ajCred, setAjCred] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [sucio, setSucio] = useState(false);

  const cargar = async () => {
    try {
      const [c, a] = await Promise.all([
        supabase.from('clientes').select('id, nombre').eq('activo', true).order('posicion'),
        supabase.from('credito_ajustes').select('*').eq('id', 1).single(),
      ]);
      setClientes(c.data || []); setAjCred(a.data);
      if (nueva) { setP({ titulo: '', cliente_id: '', atencion: '', fecha: hoyBogota(), notas: '', recomendado: null }); return; }
      const { data, error: e } = await supabase.from('propuestas_creditos').select('*').eq('id', id).single();
      if (e) throw new Error('No encontré esta propuesta.');
      const { data: pqs } = await supabase.from('paquetes').select('*, paquete_items(*)').eq('propuesta_id', id).order('orden').order('created_at');
      const { data: libres } = await supabase.from('paquetes').select('id, nombre, clientes(nombre)').is('propuesta_id', null).order('created_at', { ascending: false });
      setP({ ...data, cliente_id: data.cliente_id || '' });
      setOpciones((pqs || []).map((x) => ({ ...x, items: (x.paquete_items || []).sort((a1, b1) => a1.posicion - b1.posicion) })));
      setSueltos(libres || []);
    } catch (e) { setError(e.message || String(e)); }
  };
  useEffect(() => { cargar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aviso) return undefined; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  if (error && !p) return <div className="empty">{error}</div>;
  if (!p) return <div className="empty">Cargando…</div>;
  const cambiar = (campo, valor) => { setP((x) => ({ ...x, [campo]: valor })); setSucio(true); };
  const cliente = clientes.find((c) => c.id === p.cliente_id)?.nombre || '';

  const guardar = async () => {
    setTrabajando(true); setError('');
    const campos = { titulo: p.titulo.trim(), cliente_id: p.cliente_id || null, atencion: p.atencion.trim(), fecha: p.fecha || hoyBogota(), notas: p.notas, recomendado: p.recomendado || null };
    const r = nueva
      ? await supabase.from('propuestas_creditos').insert(campos).select('id').single()
      : await supabase.from('propuestas_creditos').update(campos).eq('id', id).select('id').single();
    setTrabajando(false);
    if (r.error) { setError('No se pudo guardar: ' + r.error.message); return null; }
    setSucio(false);
    if (nueva) navigate(`/creditos/propuesta/${r.data.id}`, { replace: true });
    else setAviso('Propuesta guardada.');
    return r.data.id;
  };

  const agregarOpcion = async () => {
    if (sucio && !(await guardar())) return;
    setTrabajando(true);
    const r = await supabase.from('paquetes').insert({
      nombre: `Opción ${opciones.length + 1}`, cliente_id: p.cliente_id || null, propuesta_id: id, orden: opciones.length,
      valor_credito: Number(ajCred?.valor_credito) || 10000, meses: 12, inicio: null,
    }).select('id').single();
    setTrabajando(false);
    if (r.error) { setError('No se pudo agregar la opción: ' + r.error.message); return; }
    navigate(`/creditos/${r.data.id}`);
  };

  const duplicar = async (o) => {
    setTrabajando(true);
    const { id: _id, paquete_items: _pi, items, clientes: _c, created_at: _ca, updated_at: _ua, ...resto } = o;
    const r = await supabase.from('paquetes').insert({ ...resto, nombre: `${o.nombre} (copia)`, estado: 'borrador', orden: opciones.length }).select('id').single();
    if (!r.error && items.length) {
      await supabase.from('paquete_items').insert(items.map(({ id: _i, paquete_id: _p, ...it }) => ({ ...it, paquete_id: r.data.id })));
    }
    setTrabajando(false);
    if (r.error) { setError('No se pudo duplicar: ' + r.error.message); return; }
    setAviso('Opción duplicada: ajústala para armar otro nivel.');
    cargar();
  };

  const mover = async (i, paso) => {
    const lista = [...opciones];
    const j = i + paso;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    setOpciones(lista);
    await Promise.all(lista.map((o, k) => supabase.from('paquetes').update({ orden: k }).eq('id', o.id)));
  };

  const quitar = async (o) => {
    await supabase.from('paquetes').update({ propuesta_id: null }).eq('id', o.id);
    if (p.recomendado === o.id) await supabase.from('propuestas_creditos').update({ recomendado: null }).eq('id', id);
    setAviso(`${o.nombre} salió de la propuesta (sigue en Paquetes).`);
    cargar();
  };

  const sumarExistente = async (pid) => {
    if (!pid) return;
    await supabase.from('paquetes').update({ propuesta_id: id, orden: opciones.length }).eq('id', pid);
    cargar();
  };

  const marcarRecomendado = async (oid) => {
    const valor = p.recomendado === oid ? null : oid;
    setP((x) => ({ ...x, recomendado: valor }));
    await supabase.from('propuestas_creditos').update({ recomendado: valor }).eq('id', id);
  };

  const armarPdf = async () => {
    const [{ generarPropuestaCreditosPdf }, { cargarLogo, cargarMarca, cargarOlocoin }, aj] = await Promise.all([
      import('../lib/propuestaCreditosPdf.js'), import('../lib/cotizacionPdf.js'),
      supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
    ]);
    const [logo, marca, olocoin] = await Promise.all([cargarLogo().catch(() => null), cargarMarca().catch(() => null), cargarOlocoin().catch(() => null)]);
    return generarPropuestaCreditosPdf({ propuesta: p, paquetes: opciones, clienteNombre: cliente, ajustes: aj.data || {}, logo, marca, olocoin });
  };
  const verPdf = async () => {
    // La pestaña se abre en el mismo clic (si se abre después, el navegador la bloquea como ventana emergente).
    const ventana = window.open('', '_blank');
    setTrabajando(true); setError('');
    try {
      const d = await armarPdf();
      const url = URL.createObjectURL(d.output('blob'));
      if (ventana) ventana.location.href = url;
      else {
        const [{ nombreArchivoPropuesta }] = await Promise.all([import('../lib/propuestaCreditosPdf.js')]);
        d.save(nombreArchivoPropuesta(p, cliente));
        setAviso('Tu navegador no dejó abrir otra pestaña: el PDF se descargó.');
      }
    } catch (e) { if (ventana) ventana.close(); setError('No se pudo armar el PDF: ' + (e.message || e)); }
    setTrabajando(false);
  };
  const descargarPdf = async () => {
    setTrabajando(true);
    try {
      const [d, { nombreArchivoPropuesta }] = await Promise.all([armarPdf(), import('../lib/propuestaCreditosPdf.js')]);
      d.save(nombreArchivoPropuesta(p, cliente));
    } catch (e) { setError('No se pudo armar el PDF: ' + (e.message || e)); }
    setTrabajando(false);
  };

  // La hoja de cada plan en un solo PDF, del precio más bajo al más alto (sin el comparativo, por ahora)
  const descargarTodo = async () => {
    setTrabajando(true); setError('');
    try {
      const [{ generarPlanCreditosPdf, unirPdfs }, { cargarLogo, cargarMarca, cargarOlocoin }, { nombreArchivoPropuesta }, aj] = await Promise.all([
        import('../lib/planCreditosPdf.js'), import('../lib/cotizacionPdf.js'), import('../lib/propuestaCreditosPdf.js'),
        supabase.from('cotizacion_ajustes').select('*').eq('id', 1).single(),
      ]);
      const [logo, marca, olocoin] = await Promise.all([cargarLogo().catch(() => null), cargarMarca().catch(() => null), cargarOlocoin().catch(() => null)]);
      const [{ data: svs }, { data: ajc }] = await Promise.all([supabase.from('servicios').select('id, valor'), supabase.from('credito_ajustes').select('rodaje').eq('id', 1).single()]);
      const hojas = [...opciones].sort((a1, b1) => (Number(a1.precio) || 0) - (Number(b1.precio) || 0)).map((o) => generarPlanCreditosPdf({ pq: o, items: o.items, cliente, ajCot: aj.data || {}, logo, marca, olocoin, servicios: svs || [], tarifasRodaje: ajc?.rodaje }).doc);
      const blob = await unirPdfs(hojas, p.titulo || 'Propuesta de planes');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombreArchivoPropuesta(p, cliente).replace(/\.pdf$/i, '') + ' planes.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) { setError('No se pudo armar el PDF: ' + (e.message || e)); }
    setTrabajando(false);
  };

  const borrar = async () => {
    if (!nueva) {
      await supabase.from('paquetes').update({ propuesta_id: null }).eq('propuesta_id', id);
      await supabase.from('propuestas_creditos').delete().eq('id', id);
    }
    navigate('/creditos');
  };

  const sinPdf = nueva || sucio || !opciones.length;
  const ivaTxt = (precio) => cop(Math.round(Number(precio) * 1.19));

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow"><Link to="/creditos">← Créditos</Link></span>
          <h1>{nueva ? 'Nueva propuesta' : p.titulo || 'Propuesta de planes'}</h1>
          <p>Arma varias opciones de paquete para el cliente. El PDF trae la hoja de cada plan, del más económico al más costoso.</p>
        </div>
        <div className="row-inline wrap">
          {VER_COMPARATIVO && <button type="button" className="btn btn-light" disabled={sinPdf || trabajando} onClick={verPdf} title={sinPdf ? 'Guarda y agrega opciones primero' : ''}>Ver PDF</button>}
          {VER_COMPARATIVO && <button type="button" className="btn btn-light" disabled={sinPdf || trabajando} onClick={descargarPdf}>Descargar PDF</button>}
          <button type="button" className="btn btn-light" disabled={sinPdf || trabajando} onClick={descargarTodo} title={sinPdf ? 'Guarda y agrega opciones primero' : 'La hoja de cada plan en un solo PDF, del más económico al más costoso'}>{trabajando ? 'Armando…' : 'Descargar los planes en un PDF'}</button>
          <button type="button" className="btn btn-dark" disabled={trabajando} onClick={guardar}>Guardar</button>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}

      <section className="block">
        <div className="grid3 cabecera-pq">
          <label className="field">Proyecto<input value={p.titulo} onChange={(e) => cambiar('titulo', e.target.value)} placeholder="Ej.: Planes de contenido 2027" /></label>
          <label className="field">Cliente
            <select value={p.cliente_id} onChange={(e) => cambiar('cliente_id', e.target.value)}>
              <option value="">— Sin cliente —</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          <label className="field">Atención<input value={p.atencion} onChange={(e) => cambiar('atencion', e.target.value)} placeholder="Persona del cliente" /></label>
          <label className="field">Fecha<input type="date" value={p.fecha || ''} onChange={(e) => cambiar('fecha', e.target.value)} /></label>
        </div>
        <label className="field">Notas para el cliente (salen en el PDF)<textarea rows={2} value={p.notas} onChange={(e) => cambiar('notas', e.target.value)} placeholder="Ej.: Los créditos no usados no se acumulan al siguiente periodo." /></label>
      </section>

      <section className="block">
        <div className="row-inline between wrap">
          <h3>Opciones de la propuesta</h3>
          <div className="row-inline wrap">
            {!nueva && sueltos.length > 0 && (
              <select aria-label="Agregar un paquete que ya existe" value="" onChange={(e) => sumarExistente(e.target.value)}>
                <option value="">+ Agregar un paquete existente…</option>
                {sueltos.map((x) => <option key={x.id} value={x.id}>{x.nombre || 'Sin nombre'}{x.clientes?.nombre ? ` · ${x.clientes.nombre}` : ''}</option>)}
              </select>
            )}
            <button type="button" className="btn btn-dark btn-sm" disabled={trabajando || nueva} onClick={agregarOpcion} title={nueva ? 'Guarda primero la propuesta' : ''}>+ Nueva opción</button>
          </div>
        </div>
        {nueva && <p className="muted">Guarda la propuesta para empezar a agregar opciones.</p>}
        {!nueva && !opciones.length && <div className="empty">Aún no hay opciones. Crea la primera con <b>+ Nueva opción</b>; luego usa <b>Duplicar</b> para armar los otros niveles más rápido.</div>}
        {opciones.length > 0 && (
          <div className="tabla-wrap">
            <table className="tabla">
              <thead><tr><th>Orden</th><th>Opción</th><th className="num">Servicios</th><th className="num">Créditos</th><th className="num">Vigencia</th><th className="num">Valor (sin IVA)</th><th className="num">Total con IVA</th><th>Recomendada</th><th aria-label="Acciones" /></tr></thead>
              <tbody>
                {opciones.map((o, i) => (
                  <tr key={o.id}>
                    <td>
                      <button type="button" className="icon-btn" aria-label={`Subir ${o.nombre}`} disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
                      <button type="button" className="icon-btn" aria-label={`Bajar ${o.nombre}`} disabled={i === opciones.length - 1} onClick={() => mover(i, 1)}>↓</button>
                    </td>
                    <td><Link to={`/creditos/${o.id}`}><b>{o.nombre || 'Sin nombre'}</b></Link></td>
                    <td className="num">{o.items.length}</td>
                    <td className="num">{num1(o.creditos)}</td>
                    <td className="num">{o.meses} {o.meses === 1 ? 'mes' : 'meses'}</td>
                    <td className="num">{cop(o.precio)}</td>
                    <td className="num">{ivaTxt(o.precio)}</td>
                    <td><input type="radio" name="recomendada" aria-label={`Recomendar ${o.nombre}`} checked={p.recomendado === o.id} onClick={() => marcarRecomendado(o.id)} readOnly /></td>
                    <td className="row-inline">
                      <Link className="btn btn-light btn-sm" to={`/creditos/${o.id}`}>Editar</Link>
                      <button type="button" className="btn btn-light btn-sm" disabled={trabajando} onClick={() => duplicar(o)}>Duplicar</button>
                      <button type="button" className="icon-btn danger" aria-label={`Quitar ${o.nombre} de la propuesta`} onClick={() => quitar(o)}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted">La opción recomendada sale destacada en verde en el PDF. Haz clic otra vez en el círculo para quitar la recomendación.</p>
      </section>

      <div className="actions">
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-light danger-txt" disabled={trabajando} onClick={borrar}>{nueva ? 'Cancelar' : 'Borrar propuesta'}</button>
      </div>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}
