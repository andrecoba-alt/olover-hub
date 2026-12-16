import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../auth/AuthGate.jsx';
import { ahoraBogota, diaCorto, festivo, hora12, primerHueco } from '../lib/fechas.js';

const ESTADOS = [
  ['revisar', 'Por revisar'],
  ['cronograma', 'En cronograma'],
  ['cotizacion', 'Esperando cotización'],
  ['descartada', 'Descartadas'],
];
// La clave 'ajuste' se conserva en la base, pero ahora significa «Sin cotización» (ajustes, cortesías o trabajos que no se cotizan).
const COT = {
  fee: { label: 'Dentro del fee', cls: 'fee', texto: 'Cabe en el fee del cliente: pasa directo al cronograma.' },
  nueva: { label: 'Cotizar', cls: 'nueva', cls: 'nueva', texto: 'Nada se ejecuta sin cotización: se crea sola la cotización en borrador y la tarea queda en Pendiente, sin agendar, hasta que el cliente apruebe.' },
  ajuste: { label: 'Sin cotización', cls: 'fee', texto: 'No necesita cotización (por ejemplo, un ajuste de algo ya cotizado): pasa directo al cronograma.' },
};
const EQUIPO_AGENDA = { anim: 'animadores', dis: 'disenadores', prov: 'proveedores' };
const PRIO = { P1: 'Urgente', P2: 'Esta semana', P3: 'Con espacio' };

const cuando = (iso) => new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
const PAL = ['#BFE9E1', '#BDE3F5', '#CBE8B0', '#C9D6FA', '#DCCFF7', '#F8D9B8', '#F6CFE0', '#F5E3A1', '#D5D9F2', '#FFD6CC', '#D7F0C2', '#E8DCCB', '#C8EEF0', '#F3C9C9'];

export default function Solicitudes() {
  const [estado, setEstado] = useState('revisar');
  const [filas, setFilas] = useState(null);
  const [conteos, setConteos] = useState({});
  const [selId, setSelId] = useState(null);
  const [cat, setCat] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('clientes').select('id, nombre, color, posicion').eq('activo', true).order('posicion'),
      supabase.from('personas').select('id, nombre, agenda_id, color, almuerzo, habilidades, posicion').eq('activo', true).order('posicion'),
      supabase.from('agendas').select('id, nombre, posicion').order('posicion'),
    ]).then(([c, p, a]) => {
      const e = c.error || p.error || a.error;
      if (e) { setError(e.message); return; }
      setCat({ clientes: c.data, personas: p.data, agendas: a.data });
    });
  }, []);

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      supabase.from('solicitudes').select('*').eq('estado', estado).order('recibido_at', { ascending: false }).limit(100)
        .then(({ data, error: e }) => { if (!vivo) return; if (e) setError(e.message); else { setError(''); setFilas(data); } });
      Promise.all(ESTADOS.map(([id]) => supabase.from('solicitudes').select('id', { count: 'exact', head: true }).eq('estado', id)))
        .then((rs) => vivo && setConteos(Object.fromEntries(rs.map((r, i) => [ESTADOS[i][0], r.count || 0]))));
    };
    setFilas(null);
    cargar();
    const canal = supabase.channel('hub-solicitudes-' + estado)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, cargar).subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, [estado]);

  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const sel = filas && (filas.find((f) => f.id === selId) || filas[0]);
  const colorCliente = (nombre) => {
    if (!cat || !nombre) return '#E6E6EA';
    const i = cat.clientes.findIndex((c) => c.nombre === nombre);
    return i < 0 ? '#E6E6EA' : cat.clientes[i].color || PAL[i % PAL.length];
  };

  const terminar = (msg) => {
    setAviso(msg);
    const resto = (filas || []).filter((f) => f.id !== sel?.id);
    setSelId(resto[0]?.id || null);
  };

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Llegan a solicitudes@oloverstudio.com</span>
          <h1>Solicitudes</h1>
          <p>El agente lee cada correo y propone cliente, piezas, prioridad y a quién asignarlo. Tú confirmas y pasa al cronograma.</p>
        </div>
      </header>

      <div role="tablist" aria-label="Estado" className="seg">
        {ESTADOS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={estado === id} className={estado === id ? 'on' : ''} onClick={() => { setEstado(id); setSelId(null); }}>
            {label}<span className={'count' + (id === 'revisar' && conteos[id] ? ' hot' : '')}>{conteos[id] ?? '–'}</span>
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="sol-layout">
        <section className="sol-list" aria-label="Bandeja">
          {filas === null && !error && <div className="empty">Cargando…</div>}
          {filas && filas.length === 0 && (
            <div className="empty">{estado === 'revisar' ? 'Todo al día. Cuando llegue un correo a solicitudes@, aparece aquí en máximo 2 minutos.' : 'No hay solicitudes aquí.'}</div>
          )}
          {filas && filas.map((f) => {
            const p = f.prioridad || f.prioridad_sugerida;
            const c = COT[f.cotizacion];
            const piezas = Array.isArray(f.piezas) ? f.piezas : [];
            const on = sel && sel.id === f.id;
            return (
              <button type="button" key={f.id} className={'sol-item' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setSelId(f.id)}>
                <span className="sol-top">
                  <span className="dot" style={{ background: colorCliente(f.cliente) }} />
                  <span className="from">{f.remitente_nombre || f.remitente_email}</span>
                  <span className="when">{cuando(f.recibido_at)}</span>
                </span>
                <span className="subj">{f.titulo || f.asunto}</span>
                <span className="snip">{(f.cuerpo || '').slice(0, 140)}</span>
                <span className="chips">
                  {p && <span className={'chip ' + p.toLowerCase()}>{f.prioridad ? p : 'Sugerida ' + p}</span>}
                  {c && <span className={'chip ' + c.cls}>{c.label}</span>}
                  {piezas.length > 1 && <span className="chip">{piezas.length} piezas</span>}
                  {f.actualizada && <span className="chip p2">Respuesta nueva</span>}
                  {f.error_agente && <span className="chip p1">Sin clasificar</span>}
                </span>
              </button>
            );
          })}
        </section>

        {sel && cat && sel.estado === 'revisar' && (
          <Revisar key={sel.id} s={sel} cat={cat} onListo={terminar} />
        )}
        {sel && cat && sel.estado !== 'revisar' && (
          <Procesada key={sel.id} s={sel} cat={cat} onListo={terminar} />
        )}
      </div>

      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  );
}

function Correo({ s }) {
  const extra = Array.isArray(s.mensajes_extra) ? s.mensajes_extra : [];
  const adj = Array.isArray(s.adjuntos) ? s.adjuntos : [];
  return (
    <details className="mail" open={!s.titulo}>
      <summary>Correo original{extra.length ? ` · ${extra.length} respuesta(s) más` : ''}</summary>
      <div className="mail-meta">{s.remitente_nombre} &lt;{s.remitente_email}&gt; · {cuando(s.recibido_at)}</div>
      <p className="mail-body">{s.cuerpo || '(sin texto)'}</p>
      {adj.length > 0 && <div className="mail-meta">Adjuntos: {adj.map((a) => a.nombre).join(', ')} · ábrelos desde Gmail</div>}
      {extra.map((m, i) => (
        <div key={i} className="mail-extra">
          <div className="mail-meta">{m.de} · {cuando(m.recibido_at)}</div>
          <p className="mail-body">{m.texto}</p>
        </div>
      ))}
    </details>
  );
}

function Revisar({ s, cat, onListo }) {
  const { perfil } = useAuth();
  const clienteInicial = cat.clientes.find((c) => c.nombre === s.cliente)?.id || '';
  const [titulo, setTitulo] = useState(s.titulo || s.asunto || '');
  const [clienteId, setClienteId] = useState(clienteInicial);
  const [agenda, setAgenda] = useState(EQUIPO_AGENDA[s.equipo] || 'animadores');
  const [entrega, setEntrega] = useState(s.entrega || '');
  const [piezas, setPiezas] = useState(Array.isArray(s.piezas) ? s.piezas : []);
  const [prioridad, setPrioridad] = useState(s.prioridad || '');
  const [cot, setCot] = useState(s.cotizacion || 'nueva');
  const [ocupados, setOcupados] = useState(null);
  const [personaId, setPersonaId] = useState(undefined); // undefined = usar la sugerida; '' = sin asignar
  const [slot, setSlot] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const horasSug = Math.max(1, Math.min(4, Math.round(Number(s.horas_estimadas) || 2)));
  const [verEquipo, setVerEquipo] = useState(null); // null = la agenda de la tarea; 'todos' = todo el equipo
  const equipoVisto = verEquipo || agenda;
  const personas = useMemo(() => (equipoVisto === 'todos' ? cat.personas : cat.personas.filter((p) => p.agenda_id === equipoVisto)), [cat, equipoVisto]);
  const nombreAgenda = (id) => cat.agendas.find((a) => a.id === id)?.nombre || '';

  useEffect(() => {
    setOcupados(null);
    const ids = personas.map((p) => p.id);
    if (!ids.length) { setOcupados({}); return; }
    supabase.from('horarios').select('persona_id, fecha, hora, horas').in('persona_id', ids).gte('fecha', ahoraBogota().fecha)
      .then(({ data }) => {
        const m = {};
        (data || []).forEach((h) => { (m[h.persona_id] = m[h.persona_id] || []).push(h); });
        setOcupados(m);
      });
  }, [personas]);

  const sugeridas = useMemo(() => {
    if (!ocupados) return [];
    return personas.map((p) => {
      const tiene = s.habilidad && (p.habilidades || []).includes(s.habilidad);
      const hueco = primerHueco({ ocupados: ocupados[p.id] || [], almuerzo: p.almuerzo, horas: horasSug });
      return { ...p, tiene, hueco };
    }).sort((a, b) => (b.tiene - a.tiene) || ((a.hueco ? a.hueco.fecha + a.hueco.hora : 'z').localeCompare(b.hueco ? b.hueco.fecha + b.hueco.hora : 'z')));
  }, [ocupados, personas, s.habilidad, horasSug]);

  const elegida = personaId === undefined ? (sugeridas[0]?.id || '') : personaId;
  const persona = sugeridas.find((p) => p.id === elegida);

  useEffect(() => {
    if (persona?.hueco) setSlot({ ...persona.hueco });
    else setSlot(null);
  }, [persona?.id, persona?.hueco?.fecha, persona?.hueco?.hora]); // eslint-disable-line react-hooks/exhaustive-deps

  const necesitaCot = cot === 'nueva';
  const agendar = !necesitaCot && !!persona && !!slot;
  const avisoSlot = slot && (festivo(slot.fecha) ? `El ${diaCorto(slot.fecha)} es festivo (${festivo(slot.fecha)}).` : slot.hora + slot.horas > 18 ? 'Pasa de las 6:00 PM.' : '');

  const navigate = useNavigate();
  const enviar = async () => {
    if (!prioridad) { setError('Confirma la prioridad antes de enviarla.'); return; }
    if (!titulo.trim()) { setError('Escribe el nombre de la tarea.'); return; }
    if (agendar && avisoSlot) { setError(avisoSlot); return; }
    setGuardando(true); setError('');
    try {
      const estadoTarea = agendar ? 'asignada' : 'pendiente';
      const base = { agenda_id: (agendar && persona?.agenda_id) || agenda, cliente_id: clienteId || null, prioridad, estado: estadoTarea, solicitud_id: s.id, entrega: entrega || null };
      const instrucciones = `Solicitud de ${s.remitente_nombre || s.remitente_email} (${cuando(s.recibido_at)}):\n\n${s.cuerpo || ''}`.slice(0, 8000);
      const { data: tarea, error: e1 } = await supabase.from('tareas').insert({ ...base, titulo: titulo.trim(), instrucciones }).select('id').single();
      if (e1) throw e1;
      const partes = piezas.map((p) => p.trim()).filter(Boolean);
      if (partes.length) {
        const { error: e2 } = await supabase.from('tareas').insert(partes.map((p, i) => ({ ...base, padre_id: tarea.id, titulo: p, posicion: i, estado: 'pendiente' })));
        if (e2) throw e2;
      }
      if (agendar) {
        const { error: e3 } = await supabase.from('horarios').insert({ tarea_id: tarea.id, persona_id: persona.id, fecha: slot.fecha, hora: slot.hora, horas: slot.horas });
        if (e3) throw e3;
      }
      const clienteNombre = cat.clientes.find((c) => c.id === clienteId)?.nombre || null;
      const { error: e4 } = await supabase.from('solicitudes').update({
        estado: necesitaCot ? 'cotizacion' : 'cronograma', prioridad, cotizacion: cot, titulo: titulo.trim(), cliente: clienteNombre,
        equipo: Object.keys(EQUIPO_AGENDA).find((k) => EQUIPO_AGENDA[k] === agenda), piezas: partes, entrega: entrega || null,
        asignar_a: persona?.nombre || null, tarea_id: tarea.id, revisada_por: perfil.email, revisada_at: new Date().toISOString(), actualizada: false,
      }).eq('id', s.id);
      if (e4) throw e4;
      if (necesitaCot && perfil.esAdmin) {
        // La base crea sola el borrador de la cotización: se abre para llenar los ítems.
        const { data: cz } = await supabase.from('cotizaciones').select('id').eq('solicitud_id', s.id).limit(1).maybeSingle();
        if (cz) { navigate(`/cotizaciones/${cz.id}`); return; }
      }
      onListo(necesitaCot ? 'Quedó en Pendiente y se creó la cotización en borrador para administración.' : agendar ? `Agendada para ${persona.nombre}: ${diaCorto(slot.fecha)}, ${hora12(slot.hora)}.` : 'Quedó en Pendiente del cronograma.');
    } catch (e) {
      setError('No se pudo guardar: ' + (e.message || e));
      setGuardando(false);
    }
  };

  const descartar = async () => {
    setGuardando(true);
    const { error: e } = await supabase.from('solicitudes').update({ estado: 'descartada', revisada_por: perfil.email, revisada_at: new Date().toISOString() }).eq('id', s.id);
    if (e) { setError(e.message); setGuardando(false); return; }
    onListo('Solicitud descartada. Puedes devolverla desde Descartadas.');
  };

  const etiquetaEnviar = necesitaCot ? (perfil.esAdmin ? 'Enviar y abrir la cotización' : 'Enviar a Pendiente (espera cotización)') : agendar ? `Enviar al cronograma de ${persona.nombre}` : 'Enviar a Pendiente';

  return (
    <article className="sol-detail" aria-label="Revisar solicitud">
      <div>
        <span className="eyebrow">{s.remitente_nombre} · {cuando(s.recibido_at)}</span>
        <h2 className="detail-title">{s.asunto}</h2>
        <a className="small-link" href={`https://mail.google.com/mail/u/?authuser=solicitudes@oloverstudio.com#all/${s.thread_id}`} target="_blank" rel="noreferrer">Abrir en Gmail</a>
      </div>

      <Correo s={s} />
      {s.error_agente && <div className="alert">El agente no pudo clasificar este correo. Llena los campos a mano.</div>}

      <section className="block">
        <h3>Lo que entendió el agente <small>· corrige lo que haga falta</small></h3>
        <div className="grid2">
          <label className="field">Nombre de la tarea<input value={titulo} onChange={(e) => setTitulo(e.target.value)} /></label>
          <label className="field">Cliente
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">— Sin cliente —</option>
              {cat.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          <label className="field">Agenda
            <select value={agenda} onChange={(e) => { setAgenda(e.target.value); setVerEquipo(null); setPersonaId(undefined); }}>
              {cat.agendas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </label>
          <label className="field">Entrega que piden<input type="date" value={entrega} onChange={(e) => setEntrega(e.target.value)} /></label>
        </div>
        <div className="field">
          <span>Piezas → subtareas</span>
          {piezas.map((p, i) => (
            <div className="row-inline" key={i}>
              <input aria-label={`Pieza ${i + 1}`} value={p} onChange={(e) => setPiezas(piezas.map((x, j) => (j === i ? e.target.value : x)))} />
              <button type="button" className="icon-btn danger" aria-label="Quitar pieza" onClick={() => setPiezas(piezas.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          {!piezas.length && <small className="muted">Una sola pieza: entra como tarea sin subtareas.</small>}
          <button type="button" className="btn-dashed" onClick={() => setPiezas([...piezas, `Pieza ${piezas.length + 1}`])}>+ Agregar pieza</button>
        </div>
      </section>

      <section className="block">
        <h3>Confirma la prioridad</h3>
        {s.prioridad_sugerida && <p className="muted">Sugerencia del agente: <b>{s.prioridad_sugerida}</b>{s.razon_prioridad ? ` · ${s.razon_prioridad}` : ''}</p>}
        <div className="opts3">
          {['P1', 'P2', 'P3'].map((p) => (
            <button type="button" key={p} aria-pressed={prioridad === p} className={'opt ' + p.toLowerCase() + (prioridad === p ? ' on' : '') + (s.prioridad_sugerida === p ? ' sug' : '')} onClick={() => setPrioridad(p)}>
              <b>{p}{s.prioridad_sugerida === p ? ' · sugerida' : ''}</b><small>{PRIO[p]}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <h3>Cotización</h3>
        <div className="opts3">
          {Object.entries(COT).map(([k, v]) => (
            <button type="button" key={k} aria-pressed={cot === k} className={'opt ' + (cot === k ? 'on' : '')} onClick={() => setCot(k)}>
              <b>{v.label}</b>{s.cotizacion === k && <small>sugerida</small>}
            </button>
          ))}
        </div>
        <p className={'note ' + COT[cot].cls}>{COT[cot].texto}</p>
      </section>

      <section className="block">
        <h3>¿A quién se lo damos?</h3>
        <div className="equipos" role="tablist" aria-label="Equipo">
          {cat.agendas.map((a) => (
            <button type="button" key={a.id} role="tab" aria-selected={equipoVisto === a.id} className={'chip-eq' + (equipoVisto === a.id ? ' on' : '')}
              onClick={() => { setVerEquipo(null); setAgenda(a.id); setPersonaId(undefined); }}>{a.nombre}</button>
          ))}
          <button type="button" role="tab" aria-selected={equipoVisto === 'todos'} className={'chip-eq' + (equipoVisto === 'todos' ? ' on' : '')}
            onClick={() => { setVerEquipo('todos'); setPersonaId(undefined); }}>Todo el equipo</button>
        </div>
        <p className="muted">Ordenado por habilidad{s.habilidad ? ` (${s.habilidad})` : ''} y por el primer hueco libre de {horasSug} h en su agenda. Si no es para este equipo, cambia de pestaña o mira todo el equipo.</p>
        {!ocupados && <div className="muted">Buscando huecos libres…</div>}
        {sugeridas.map((p, i) => (
          <button type="button" key={p.id} aria-pressed={elegida === p.id} className={'person' + (elegida === p.id ? ' on' : '')} onClick={() => { setPersonaId(p.id); if (p.agenda_id !== agenda) setAgenda(p.agenda_id); }}>
            <span className="avatar sm" style={{ background: p.color, color: '#101523' }}>{p.nombre[0]}</span>
            <span className="grow"><span className="name-row"><b>{p.nombre}</b>{i === 0 && p.tiene && <span className="tag-lime">Recomendado</span>}</span>
              <small>{equipoVisto === 'todos' ? `${nombreAgenda(p.agenda_id)} · ` : ''}{p.tiene ? 'Tiene la habilidad' : (p.habilidades || []).join(', ') || 'Sin habilidades registradas'}</small></span>
            <span className="slot">{p.hueco ? `Libre ${diaCorto(p.hueco.fecha)}, ${hora12(p.hueco.hora)}` : 'Sin hueco en 30 días'}</span>
          </button>
        ))}
        <button type="button" aria-pressed={elegida === ''} className={'person' + (elegida === '' ? ' on' : '')} onClick={() => setPersonaId('')}>
          <span className="grow"><b>Sin asignar todavía</b><small>Queda en Pendiente para arrastrarla después</small></span>
        </button>
        {agendar && (
          <div className="grid3">
            <label className="field">Día<input type="date" value={slot.fecha} onChange={(e) => e.target.value && setSlot({ ...slot, fecha: e.target.value })} /></label>
            <label className="field">Hora
              <select value={slot.hora} onChange={(e) => setSlot({ ...slot, hora: Number(e.target.value) })}>
                {Array.from({ length: 10 }, (_, i) => 8 + i).map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
              </select>
            </label>
            <label className="field">Horas
              <select value={slot.horas} onChange={(e) => setSlot({ ...slot, horas: Number(e.target.value) })}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} h</option>)}
              </select>
            </label>
          </div>
        )}
        {agendar && avisoSlot && <div className="alert">{avisoSlot}</div>}
      </section>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="actions">
        <button type="button" className="btn btn-light" onClick={descartar} disabled={guardando}>Descartar</button>
        <span className="grow" />
        <button type="button" className="btn btn-dark" onClick={enviar} disabled={guardando}>
          <span style={{ color: 'var(--lime)' }}>→</span>{guardando ? 'Guardando…' : etiquetaEnviar}
        </button>
      </div>
    </article>
  );
}

function Procesada({ s, onListo }) {
  const { perfil } = useAuth();
  const [trabajando, setTrabajando] = useState(false);
  const [cotId, setCotId] = useState(null);
  useEffect(() => {
    if (s.estado !== 'cotizacion' || !perfil.esAdmin) return;
    supabase.from('cotizaciones').select('id').eq('solicitud_id', s.id).limit(1).maybeSingle().then(({ data }) => setCotId(data?.id || null));
  }, [s.id, s.estado, perfil.esAdmin]);
  const textos = {
    cronograma: s.asignar_a ? `Se creó la tarea y quedó agendada para ${s.asignar_a}.` : 'Se creó la tarea en Pendiente del cronograma.',
    cotizacion: 'Se creó la tarea en Pendiente, sin agendar, y la cotización en borrador. La tarea se agenda cuando el cliente apruebe.',
    descartada: 'Descartada. No se creó ninguna tarea.',
  };
  const devolver = async () => {
    setTrabajando(true);
    await supabase.from('solicitudes').update({ estado: 'revisar' }).eq('id', s.id);
    onListo('Devuelta a Por revisar.');
  };
  return (
    <article className="sol-detail" aria-label="Solicitud procesada">
      <span className="eyebrow">{s.remitente_nombre} · {cuando(s.recibido_at)}</span>
      <h2 className="detail-title">{s.titulo || s.asunto}</h2>
      <p>{textos[s.estado]}</p>
      {s.revisada_por && <p className="muted">Revisada por {s.revisada_por}{s.revisada_at ? ` · ${cuando(s.revisada_at)}` : ''}</p>}
      <Correo s={s} />
      <div className="actions">
        {s.estado === 'descartada' && <button type="button" className="btn btn-light" onClick={devolver} disabled={trabajando}>Devolver a Por revisar</button>}
        {s.estado === 'cotizacion' && (perfil.esAdmin
          ? <Link className="btn btn-dark" to={cotId ? `/cotizaciones/${cotId}` : `/cotizaciones/nueva?solicitud=${s.id}`}>{cotId ? 'Abrir cotización' : 'Crear cotización'}</Link>
          : <span className="muted">La cotización quedó en borrador para administración.</span>)}
        {s.estado !== 'descartada' && <Link className="btn btn-light" to="/cronograma">Ver en el cronograma</Link>}
      </div>
    </article>
  );
}
