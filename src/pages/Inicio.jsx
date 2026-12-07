// Inicio: lo de hoy para cada persona (su día, recordatorios, entregas, avisos, quién no está y noticias)
// y, para administración, la carga del equipo, lo que espera aprobación y las solicitudes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthGate.jsx';
import { supabase } from '../lib/supabase.js';
import { ahoraBogota, desdeIso, diaCorto, festivo, hora12, iso, sumarDias, esHabil } from '../lib/fechas.js';
import { EST, PAL, SIN_CLIENTE, diaSemana, lunesDe, tramos } from '../crono/util.js';

const JORNADA = 9; // de 8 a 6 menos el almuerzo
const MOTIVOS = ['Vacaciones', 'Permiso', 'Fuera de la oficina'];

const fechaLarga = (f) => {
  const s = desdeIso(f).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const rango = (h, n) => `${hora12(h)} – ${hora12(h + n)}`;
const primerLink = (t) => (t || '').match(/https?:\/\/\S+/)?.[0] || null;

export default function Inicio({ porRevisar }) {
  const { perfil } = useAuth();
  const nombre = (perfil.nombre || perfil.email).split(' ')[0];
  const { fecha: hoy } = ahoraBogota();
  const lunes = iso(lunesDe(desdeIso(hoy)));
  const semana = [0, 1, 2, 3, 4].map((i) => iso(sumarDias(desdeIso(lunes), i)));
  const semana7 = [0, 1, 2, 3, 4, 5, 6].map((i) => iso(sumarDias(desdeIso(lunes), i)));
  const en7 = iso(sumarDias(desdeIso(hoy), 7));

  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    const [pe, cl, ta, ho, ev, re, av, au, no] = await Promise.all([
      supabase.from('personas').select('id, nombre, color, almuerzo, agenda_id, cumpleanos, posicion').eq('activo', true).order('posicion'),
      supabase.from('clientes').select('id, nombre, color, posicion').eq('activo', true).order('posicion'),
      supabase.from('tareas').select('id, padre_id, titulo, estado, prioridad, cliente_id, entrega, recurrencia, entregable').is('eliminada_at', null).limit(5000),
      supabase.from('horarios').select('id, tarea_id, persona_id, fecha, hora, horas').gte('fecha', lunes).lte('fecha', semana[4]).limit(5000),
      supabase.from('eventos_calendario').select('id, persona_id, fecha, hora, horas, titulo, enlace').eq('fecha', hoy),
      supabase.from('recordatorios').select('id, texto, hecho_at, created_at').order('created_at'),
      supabase.from('avisos').select('id, texto, hasta, created_at').or(`hasta.is.null,hasta.gte.${hoy}`).order('created_at', { ascending: false }),
      supabase.from('ausencias').select('id, persona_id, desde, hasta, motivo').lte('desde', semana7[6]).gte('hasta', lunes).order('desde'),
      supabase.from('noticias').select('*').gte('fecha', iso(sumarDias(desdeIso(lunes), -7))).order('fecha', { ascending: false }).order('posicion').limit(60),
    ]);
    // Si aún no existe la columna de cumpleaños, se cargan las personas sin ella.
    if (pe.error) Object.assign(pe, await supabase.from('personas').select('id, nombre, color, almuerzo, agenda_id, posicion').eq('activo', true).order('posicion'));
    const err = pe.error || cl.error || ta.error || ho.error;
    if (err) { setError(err.message); return; }
    // Para "mis entregas" hace falta saber a quién está asignada cada tarea, aunque sea en otra semana.
    const conEntrega = ta.data.filter((t) => !t.padre_id && t.entrega && t.entrega <= en7 && t.estado !== 'terminada');
    const familia = ta.data.filter((t) => conEntrega.some((c) => c.id === t.id || c.id === t.padre_id)).map((t) => t.id);
    const ha = familia.length ? await supabase.from('horarios').select('tarea_id, persona_id').in('tarea_id', familia) : { data: [] };
    const fechaNoticias = no.data?.[0]?.fecha;
    setD({
      personas: pe.data, clientes: cl.data, tareas: ta.data, horarios: ho.data, eventos: ev.error ? [] : ev.data,
      recordatorios: re.error ? null : re.data, avisos: av.error ? null : av.data, ausencias: au.error ? null : au.data,
      noticias: no.error ? null : (no.data || []).filter((n) => n.fecha === fechaNoticias),
      noticiasAntes: no.error ? [] : (no.data || []).filter((n) => n.fecha !== fechaNoticias),
      asignaciones: ha.data || [], conEntrega,
    });
  }, [hoy, lunes, en7]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { cargar(); }, [cargar]);

  const ctx = useMemo(() => {
    if (!d) return null;
    const T = Object.fromEntries(d.tareas.map((t) => [t.id, t]));
    const P = Object.fromEntries(d.personas.map((p) => [p.id, p]));
    const colores = Object.fromEntries(d.clientes.map((c, i) => [c.id, c.color || PAL[i % PAL.length]]));
    const C = Object.fromEntries(d.clientes.map((c) => [c.id, c.nombre]));
    const madre = (t) => (t.padre_id ? T[t.padre_id] || t : t);

    // Bloques de una persona en una fecha: horarios, tareas recurrentes y reuniones.
    const bloques = (personaId, fecha, conEventos = true) => {
      const out = [];
      d.horarios.forEach((h) => {
        const t = T[h.tarea_id];
        if (h.persona_id !== personaId || h.fecha !== fecha || !t) return;
        const m = madre(t);
        out.push({ key: h.id, hora: h.hora, horas: h.horas, titulo: t.padre_id ? `${m.titulo} · ${t.titulo}` : t.titulo, cliente: C[m.cliente_id], color: colores[m.cliente_id] || SIN_CLIENTE, estado: t.estado });
      });
      if (esHabil(fecha)) {
        d.tareas.forEach((t) => {
          const r = t.recurrencia;
          if (!r || t.estado === 'terminada' || !r.personas?.includes(personaId) || !r.dias?.includes(diaSemana(fecha)) || (r.desde && fecha < r.desde)) return;
          tramos(r.hora, r.horas, P[personaId]?.almuerzo ?? 13).forEach(([hora, n], i) => out.push({
            key: `r-${t.id}-${i}`, hora, horas: n, titulo: t.titulo, cliente: C[t.cliente_id], color: colores[t.cliente_id] || SIN_CLIENTE, estado: t.estado, recurrente: true,
          }));
        });
      }
      if (conEventos) d.eventos.forEach((e) => {
        if (e.persona_id === personaId && e.fecha === fecha) out.push({ key: 'e-' + e.id, hora: e.hora, horas: e.horas, titulo: e.titulo || 'Reunión', enlace: e.enlace, evento: true });
      });
      return out.sort((a, b) => a.hora - b.hora);
    };

    const ausente = (personaId, fecha) => (d.ausencias || []).some((a) => a.persona_id === personaId && a.desde <= fecha && a.hasta >= fecha);
    const carga = d.personas.map((p) => {
      const dias = semana.filter((f) => esHabil(f) && !ausente(p.id, f));
      const horas = semana.reduce((s, f) => s + bloques(p.id, f, false).reduce((x, b) => x + b.horas, 0), 0);
      const capacidad = dias.length * JORNADA;
      return { p, horas, capacidad, pct: capacidad ? Math.round((horas / capacidad) * 100) : 0 };
    });

    const asignadaA = (tareaId, personaId) => {
      const fam = d.tareas.filter((t) => t.id === tareaId || t.padre_id === tareaId);
      return d.asignaciones.some((h) => h.persona_id === personaId && fam.some((t) => t.id === h.tarea_id))
        || fam.some((t) => t.recurrencia?.personas?.includes(personaId));
    };
    const entregas = d.conEntrega
      .filter((t) => perfil.esAdmin || (perfil.persona_id && asignadaA(t.id, perfil.persona_id)))
      .sort((a, b) => (a.entrega < b.entrega ? -1 : 1));
    const revision = d.tareas.filter((t) => !t.padre_id && t.estado === 'revision');

    return { P, C, colores, bloques, carga, entregas, revision };
  }, [d, perfil.esAdmin, perfil.persona_id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="empty">No pude cargar el inicio: {error}</div>;
  if (!ctx) return <div className="empty">Cargando…</div>;

  const miPersona = perfil.persona_id ? ctx.P[perfil.persona_id] : null;
  const misBloques = miPersona ? ctx.bloques(miPersona.id, hoy) : [];
  const fest = festivo(hoy);

  return (
    <div className="inicio">
      <header className="page-head">
        <div>
          <span className="eyebrow">{fechaLarga(hoy)}{fest ? ` · Festivo: ${fest}` : ''}</span>
          <h1>Hola, {nombre}</h1>
          <p>{miPersona ? (misBloques.length ? `Hoy tienes ${misBloques.length} ${misBloques.length === 1 ? 'cosa agendada' : 'cosas agendadas'}.` : 'Hoy no tienes nada agendado todavía.') : 'Esto es lo que pasa hoy en el estudio.'}</p>
        </div>
      </header>

      {perfil.esAdmin && (
        <section className="inicio-admin">
          <CargaEquipo carga={ctx.carga} />
          <div className="inicio-col">
            <ParaAprobar tareas={ctx.revision} C={ctx.C} recargar={cargar} />
            <div className="card ini-card ini-solicitudes">
              <div>
                <h2>Solicitudes por revisar</h2>
                <div className="ini-numero">{porRevisar}</div>
              </div>
              <Link className="btn btn-dark" to="/solicitudes">Ver solicitudes</Link>
            </div>
          </div>
        </section>
      )}

      <section className="inicio-grid">
        <div className="inicio-col">
          {miPersona && <MiDia bloques={misBloques} almuerzo={miPersona.almuerzo} />}
          {(perfil.esAdmin || !miPersona) && (
            <HoyEstudio personas={d.personas.filter((p) => p.id !== miPersona?.id)} bloques={(id) => ctx.bloques(id, hoy)} />
          )}
          <Entregas tareas={ctx.entregas} hoy={hoy} C={ctx.C} colores={ctx.colores} esAdmin={perfil.esAdmin} />
        </div>
        <div className="inicio-col">
          <Recordatorios lista={d.recordatorios} lunes={lunes} recargar={cargar} />
          <Avisos avisos={d.avisos} esAdmin={perfil.esAdmin} recargar={cargar} />
          <QuienNoEsta d={d} P={ctx.P} semana7={semana7} esAdmin={perfil.esAdmin} recargar={cargar} />
        </div>
      </section>

      <Noticias noticias={d.noticias} antes={d.noticiasAntes} lunes={lunes} />
    </div>
  );
}

// ---- Bloques de la pantalla ---------------------------------------------------------------

function MiDia({ bloques, almuerzo }) {
  const filas = [...bloques, { key: 'almuerzo', hora: almuerzo, horas: 1, titulo: 'Almuerzo', almuerzo: true }].sort((a, b) => a.hora - b.hora);
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>Mi día</h2><Link to="/cronograma">Ver agenda</Link></div>
      {!bloques.length && <p className="ini-vacio">No tienes tareas ni reuniones para hoy.</p>}
      <ul className="ini-dia">
        {filas.map((b) => (
          <li key={b.key} className={b.almuerzo ? 'almuerzo' : b.evento ? 'evento' : ''}>
            <span className="ini-hora">{rango(b.hora, b.horas)}</span>
            <span className="ini-barra" style={{ background: b.evento ? '#FFFFFF' : b.almuerzo ? 'var(--soft)' : b.color }} />
            <span className="ini-que">
              <b>{b.titulo}</b>
              {b.evento ? (b.enlace ? <a href={b.enlace} target="_blank" rel="noreferrer">Reunión · abrir</a> : <small>Reunión</small>)
                : !b.almuerzo && <small>{[b.cliente, b.recurrente ? 'Se repite' : '', EST[b.estado]?.label].filter(Boolean).join(' · ')}</small>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HoyEstudio({ personas, bloques }) {
  const conAlgo = personas.map((p) => ({ p, bs: bloques(p.id) }));
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>Hoy en el estudio</h2><Link to="/cronograma">Ver agenda</Link></div>
      <ul className="ini-estudio">
        {conAlgo.map(({ p, bs }) => (
          <li key={p.id}>
            <span className="ini-avatar" style={{ background: p.color }}>{p.nombre[0]}</span>
            <span className="ini-que">
              <b>{p.nombre}</b>
              <small>{bs.length ? bs.map((b) => `${hora12(b.hora)} ${b.titulo}`).join(' · ') : 'Sin nada agendado'}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Entregas({ tareas, hoy, C, colores, esAdmin }) {
  const manana = iso(sumarDias(desdeIso(hoy), 1));
  const cuando = (f) => (f < hoy ? 'Atrasada' : f === hoy ? 'Hoy' : f === manana ? 'Mañana' : diaCorto(f));
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>{esAdmin ? 'Entregas próximas' : 'Mis entregas próximas'}</h2></div>
      {!tareas.length && <p className="ini-vacio">Nada por entregar en los próximos 7 días.</p>}
      <ul className="ini-lista">
        {tareas.map((t) => (
          <li key={t.id}>
            <span className={'ini-cuando' + (t.entrega < hoy ? ' tarde' : t.entrega === hoy ? ' hoy' : '')}>{cuando(t.entrega)}</span>
            <span className="ini-barra" style={{ background: colores[t.cliente_id] || SIN_CLIENTE }} />
            <span className="ini-que"><b>{t.titulo}</b><small>{[C[t.cliente_id], EST[t.estado]?.label, t.prioridad].filter(Boolean).join(' · ')}</small></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Recordatorios({ lista, lunes, recargar }) {
  const [texto, setTexto] = useState('');
  const [items, setItems] = useState(lista || []);
  useEffect(() => { setItems(lista || []); }, [lista]);
  if (lista === null) return <div className="card ini-card"><h2>Mis recordatorios</h2><p className="ini-vacio">Falta activar esta sección (paso de la base de datos).</p></div>;

  const visibles = items.filter((r) => !r.hecho_at || r.hecho_at >= `${lunes}T05:00:00Z`)
    .sort((a, b) => (!!a.hecho_at - !!b.hecho_at) || (a.created_at < b.created_at ? -1 : 1));
  const agregar = async (e) => {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setTexto('');
    const { data, error } = await supabase.from('recordatorios').insert({ texto: t }).select().single();
    if (error) { setTexto(t); return; }
    setItems((x) => [...x, data]);
  };
  const marcar = async (r) => {
    const hecho_at = r.hecho_at ? null : new Date().toISOString();
    setItems((x) => x.map((y) => (y.id === r.id ? { ...y, hecho_at } : y)));
    const { error } = await supabase.from('recordatorios').update({ hecho_at }).eq('id', r.id);
    if (error) recargar();
  };
  const quitar = async (r) => {
    setItems((x) => x.filter((y) => y.id !== r.id));
    const { error } = await supabase.from('recordatorios').delete().eq('id', r.id);
    if (error) recargar();
  };
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>Mis recordatorios</h2><small className="ini-nota">Solo los ves tú</small></div>
      <form className="ini-agregar" onSubmit={agregar}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Algo que no quieras olvidar esta semana…" maxLength={300} aria-label="Nuevo recordatorio" />
        <button type="submit" className="btn btn-dark" disabled={!texto.trim()}>Agregar</button>
      </form>
      {!visibles.length && <p className="ini-vacio">Sin recordatorios. Lo que marques se archiva solo al empezar la semana.</p>}
      <ul className="ini-checks">
        {visibles.map((r) => (
          <li key={r.id} className={r.hecho_at ? 'hecho' : ''}>
            <label>
              <input type="checkbox" checked={!!r.hecho_at} onChange={() => marcar(r)} />
              <span>{r.texto}</span>
            </label>
            <button type="button" className="ini-x" onClick={() => quitar(r)} aria-label={`Borrar “${r.texto}”`}>×</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Avisos({ avisos, esAdmin, recargar }) {
  const [texto, setTexto] = useState('');
  const [hasta, setHasta] = useState('');
  if (avisos === null) return null;
  if (!avisos.length && !esAdmin) return null;
  const publicar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return;
    const { error } = await supabase.from('avisos').insert({ texto: texto.trim(), hasta: hasta || null });
    if (!error) { setTexto(''); setHasta(''); recargar(); }
  };
  const quitar = async (a) => { await supabase.from('avisos').delete().eq('id', a.id); recargar(); };
  return (
    <div className="card ini-card ini-avisos">
      <div className="ini-head"><h2>Avisos del estudio</h2></div>
      {!avisos.length && <p className="ini-vacio">No hay avisos. Lo que publiques aquí lo ve todo el equipo al entrar.</p>}
      <ul className="ini-lista">
        {avisos.map((a) => (
          <li key={a.id}>
            <span className="ini-punto" />
            <span className="ini-que"><b>{a.texto}</b>{a.hasta && <small>Hasta el {diaCorto(a.hasta)}</small>}</span>
            {esAdmin && <button type="button" className="ini-x" onClick={() => quitar(a)} aria-label="Quitar aviso">×</button>}
          </li>
        ))}
      </ul>
      {esAdmin && (
        <form className="ini-agregar" onSubmit={publicar}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nuevo aviso para el equipo…" maxLength={500} aria-label="Nuevo aviso" />
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Mostrar hasta" title="Mostrar hasta (opcional)" />
          <button type="submit" className="btn btn-dark" disabled={!texto.trim()}>Publicar</button>
        </form>
      )}
    </div>
  );
}

function QuienNoEsta({ d, P, semana7, esAdmin, recargar }) {
  const [editar, setEditar] = useState(false);
  const festivos = semana7.slice(0, 5).map((f) => ({ f, n: festivo(f) })).filter((x) => x.n);
  const cumples = d.personas.filter((p) => p.cumpleanos && semana7.some((f) => f.slice(5) === p.cumpleanos.slice(5)))
    .map((p) => ({ p, f: semana7.find((f) => f.slice(5) === p.cumpleanos.slice(5)) }));
  const ausencias = d.ausencias || [];
  const nada = !festivos.length && !cumples.length && !ausencias.length;
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>Esta semana</h2>{esAdmin && d.ausencias !== null && <button type="button" className="btn btn-light btn-sm" onClick={() => setEditar(true)}>Editar</button>}</div>
      {nada && <p className="ini-vacio">Todo el equipo está, sin festivos ni cumpleaños.</p>}
      <ul className="ini-lista">
        {festivos.map((x) => <li key={x.f}><span className="ini-emoji" aria-hidden="true">🇨🇴</span><span className="ini-que"><b>Festivo: {x.n}</b><small>{diaCorto(x.f)}</small></span></li>)}
        {ausencias.map((a) => <li key={a.id}><span className="ini-emoji" aria-hidden="true">🌴</span><span className="ini-que"><b>{P[a.persona_id]?.nombre || 'Alguien'} · {a.motivo}</b><small>{a.desde === a.hasta ? diaCorto(a.desde) : `${diaCorto(a.desde)} al ${diaCorto(a.hasta)}`}</small></span></li>)}
        {cumples.map(({ p, f }) => <li key={p.id}><span className="ini-emoji" aria-hidden="true">🎂</span><span className="ini-que"><b>Cumpleaños de {p.nombre}</b><small>{diaCorto(f)}</small></span></li>)}
      </ul>
      {editar && <EditarSemana d={d} cerrar={() => setEditar(false)} recargar={recargar} />}
    </div>
  );
}

function EditarSemana({ d, cerrar, recargar }) {
  const [nueva, setNueva] = useState({ persona_id: d.personas[0]?.id || '', desde: '', hasta: '', motivo: MOTIVOS[0] });
  const [aviso, setAviso] = useState('');
  const [todas, setTodas] = useState(null);
  useEffect(() => {
    supabase.from('ausencias').select('id, persona_id, desde, hasta, motivo').gte('hasta', ahoraBogota().fecha).order('desde').then(({ data }) => setTodas(data || []));
  }, []);
  const P = Object.fromEntries(d.personas.map((p) => [p.id, p]));
  const agregar = async (e) => {
    e.preventDefault();
    if (!nueva.desde) { setAviso('Pon desde qué día.'); return; }
    const fila = { ...nueva, hasta: nueva.hasta && nueva.hasta >= nueva.desde ? nueva.hasta : nueva.desde };
    const { data, error } = await supabase.from('ausencias').insert(fila).select().single();
    if (error) { setAviso(error.message); return; }
    setTodas((x) => [...(x || []), data].sort((a, b) => (a.desde < b.desde ? -1 : 1)));
    setNueva({ ...nueva, desde: '', hasta: '' }); setAviso(''); recargar();
  };
  const quitar = async (a) => { await supabase.from('ausencias').delete().eq('id', a.id); setTodas((x) => x.filter((y) => y.id !== a.id)); recargar(); };
  const cumple = async (p, valor) => { await supabase.from('personas').update({ cumpleanos: valor || null }).eq('id', p.id); recargar(); };
  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Quién no está y cumpleaños">
        <div className="modal-head"><h2 style={{ flex: 1 }}>Quién no está y cumpleaños</h2><button type="button" className="icon-btn" onClick={cerrar} aria-label="Cerrar">×</button></div>
        <form className="ini-form-ausencia" onSubmit={agregar}>
          <select value={nueva.persona_id} onChange={(e) => setNueva({ ...nueva, persona_id: e.target.value })} aria-label="Persona">
            {d.personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <select value={nueva.motivo} onChange={(e) => setNueva({ ...nueva, motivo: e.target.value })} aria-label="Motivo">
            {MOTIVOS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <label>Desde <input type="date" value={nueva.desde} onChange={(e) => setNueva({ ...nueva, desde: e.target.value })} /></label>
          <label>Hasta <input type="date" value={nueva.hasta} onChange={(e) => setNueva({ ...nueva, hasta: e.target.value })} /></label>
          <button type="submit" className="btn btn-dark">Agregar</button>
        </form>
        {aviso && <p className="ini-error">{aviso}</p>}
        <ul className="ini-lista">
          {(todas || []).map((a) => (
            <li key={a.id}>
              <span className="ini-que"><b>{P[a.persona_id]?.nombre} · {a.motivo}</b><small>{a.desde === a.hasta ? diaCorto(a.desde) : `${diaCorto(a.desde)} al ${diaCorto(a.hasta)}`}</small></span>
              <button type="button" className="ini-x" onClick={() => quitar(a)} aria-label="Quitar">×</button>
            </li>
          ))}
          {todas && !todas.length && <li className="ini-vacio">No hay ausencias próximas.</li>}
        </ul>
        <h3 className="ini-sub">Cumpleaños</h3>
        <div className="ini-cumples">
          {d.personas.map((p) => (
            <label key={p.id}><span>{p.nombre}</span><input type="date" defaultValue={p.cumpleanos || ''} onBlur={(e) => e.target.value !== (p.cumpleanos || '') && cumple(p, e.target.value)} /></label>
          ))}
        </div>
        <small className="ini-nota">El año no importa: solo se usan el día y el mes.</small>
      </div>
    </div>
  );
}

function CargaEquipo({ carga }) {
  const nivel = (pct) => (pct > 100 ? 'alta' : pct >= 70 ? 'bien' : 'baja');
  const total = carga.reduce((s, c) => s + c.horas, 0), cap = carga.reduce((s, c) => s + c.capacidad, 0);
  return (
    <div className="card ini-card ini-carga">
      <div className="ini-head">
        <h2>Horas asignadas del equipo</h2>
        <span className="ini-total">{cap ? Math.round((total / cap) * 100) : 0}% <small>esta semana</small></span>
      </div>
      <ul>
        {carga.map(({ p, horas, capacidad, pct }) => (
          <li key={p.id}>
            <span className="ini-nombre">{p.nombre}</span>
            <span className="ini-medidor" role="img" aria-label={`${pct}% asignado`}><span className={nivel(pct)} style={{ width: `${Math.min(100, pct)}%` }} /></span>
            <span className="ini-pct">{pct}%</span>
            <small>{horas}/{capacidad} h</small>
          </li>
        ))}
      </ul>
      <div className="ini-leyenda"><span><i className="baja" />Con espacio</span><span><i className="bien" />Bien cargado</span><span><i className="alta" />Sobrecargado</span></div>
    </div>
  );
}

function ParaAprobar({ tareas, C, recargar }) {
  const [ocupado, setOcupado] = useState('');
  const terminar = async (t) => {
    setOcupado(t.id);
    await supabase.from('tareas').update({ estado: 'terminada' }).or(`id.eq.${t.id},padre_id.eq.${t.id}`).neq('estado', 'terminada');
    setOcupado(''); recargar();
  };
  return (
    <div className="card ini-card">
      <div className="ini-head"><h2>Para aprobar</h2><small className="ini-nota">En Revisión</small></div>
      {!tareas.length && <p className="ini-vacio">Nada esperando tu aprobación.</p>}
      <ul className="ini-lista">
        {tareas.map((t) => {
          const link = primerLink(t.entregable);
          return (
            <li key={t.id}>
              <span className="ini-que"><b>{t.titulo}</b><small>{C[t.cliente_id] || 'Sin cliente'}{link && <> · <a href={link} target="_blank" rel="noreferrer">Ver entregable</a></>}</small></span>
              <button type="button" className="btn btn-light btn-sm" disabled={ocupado === t.id} onClick={() => terminar(t)}>Terminada</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const traducida = (url) => `https://translate.google.com/translate?sl=auto&tl=es&u=${encodeURIComponent(url)}`;

function Noticias({ noticias, antes, lunes }) {
  const [verSemana, setVerSemana] = useState(false);
  const [verPasada, setVerPasada] = useState(false);
  if (noticias === null) return null;
  const estaSemana = antes.filter((n) => n.fecha >= lunes);
  const pasada = antes.filter((n) => n.fecha < lunes);
  const porDia = (lista) => [...new Set(lista.map((n) => n.fecha))].map((f) => ({ f, ns: lista.filter((n) => n.fecha === f) }));
  return (
    <section className="ini-noticias">
      <div className="ini-head"><h2>Para estar al día</h2>{noticias[0] && <small className="ini-nota">{diaCorto(noticias[0].fecha)}</small>}</div>
      {!noticias.length && <p className="ini-vacio">Las noticias del día aparecen cada mañana de lunes a viernes.</p>}
      <div className="ini-noticias-grid">
        {noticias.map((n) => <Noticia key={n.id} n={n} />)}
      </div>
      {(estaSemana.length > 0 || pasada.length > 0) && (
        <div className="ini-archivo">
          {estaSemana.length > 0 && (
            <button type="button" className="btn btn-light btn-sm" onClick={() => setVerSemana((v) => !v)} aria-expanded={verSemana}>
              {verSemana ? 'Ocultar las de esta semana' : `Ver las de esta semana (${estaSemana.length})`}
            </button>
          )}
          {pasada.length > 0 && (
            <button type="button" className="btn btn-light btn-sm" onClick={() => setVerPasada((v) => !v)} aria-expanded={verPasada}>
              {verPasada ? 'Ocultar la semana pasada' : `Semana pasada (${pasada.length})`}
            </button>
          )}
        </div>
      )}
      {verSemana && porDia(estaSemana).map(({ f, ns }) => <DiaNoticias key={f} fecha={f} ns={ns} />)}
      {verPasada && porDia(pasada).map(({ f, ns }) => <DiaNoticias key={f} fecha={f} ns={ns} />)}
    </section>
  );
}

function DiaNoticias({ fecha, ns }) {
  return (
    <div className="ini-dia-noticias">
      <h3 className="ini-sub">{fechaLarga(fecha)}</h3>
      <ul>
        {ns.map((n) => {
          const enIngles = n.idioma && n.idioma !== 'es';
          return (
            <li key={n.id}>
              <a className="ini-mini-foto" href={n.url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true">
                {n.imagen ? <img src={n.imagen} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
              </a>
              <span className="ini-que">
                <a className="ini-noticia-titulo" href={n.url} target="_blank" rel="noreferrer">{n.titulo}</a>
                <small>{n.categoria} · {n.fuente}{enIngles ? ' · en inglés' : ''}</small>
                <span className="ini-mini-resumen">{n.resumen}</span>
              </span>
              {enIngles && <a className="ini-mini-trad" href={traducida(n.url)} target="_blank" rel="noreferrer">Leer en español ↗</a>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Noticia({ n }) {
  const [sinFoto, setSinFoto] = useState(!n.imagen);
  const enIngles = n.idioma && n.idioma !== 'es';
  return (
    <article className="card ini-noticia">
      <a className="ini-noticia-foto" href={n.url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true">
        {sinFoto
          ? <span className="ini-noticia-sinfoto">{n.categoria}</span>
          : <img src={n.imagen} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setSinFoto(true)} />}
      </a>
      <div className="ini-noticia-texto">
        <span className="chip">{n.categoria}</span>
        <a className="ini-noticia-titulo" href={n.url} target="_blank" rel="noreferrer">{n.titulo}</a>
        <p>{n.resumen}</p>
        <div className="ini-noticia-pie">
          <small>{n.fuente}{enIngles ? ' · en inglés' : ''}</small>
          {enIngles
            ? <a href={traducida(n.url)} target="_blank" rel="noreferrer">Leer en español ↗</a>
            : <a href={n.url} target="_blank" rel="noreferrer">Leer ↗</a>}
        </div>
      </div>
    </article>
  );
}
