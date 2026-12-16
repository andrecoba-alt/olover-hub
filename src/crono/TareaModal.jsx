import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthGate.jsx';
import { supabase } from '../lib/supabase.js';
import { DIAS, ESTADOS, PRIO, diasHabiles, tramos, uid, ventana } from './util.js';
import { ahoraBogota, diaCorto, esHabil, festivo, hora12, primerHueco } from '../lib/fechas.js';

const TIPOS = [
  ['normal', 'Normal', 'Un día, unas horas'],
  ['rango', 'Rango', 'Varios días seguidos'],
  ['rec', 'Recurrente', 'Se repite cada semana'],
];

// Formulario de tarea. Todo es borrador hasta "Guardar tarea"; "Cancelar" no cambia nada.
export default function TareaModal({ modo, tarea, datos, agendaId, personaPorDefecto, onGuardar, onCancelar, onPapelera, colorDe }) {
  const { tareas, horarios, personas, clientes, eventos, agendas } = datos;
  const esNueva = modo === 'nuevo';
  const { perfil } = useAuth();
  const esAdmin = !!perfil?.esAdmin;

  const [d, setD] = useState(() => {
    if (esNueva) {
      const hoy = ahoraBogota().fecha;
      return {
        tarea: { id: uid(), padre_id: null, agenda_id: agendaId, cliente_id: null, titulo: '', estado: 'pendiente', prioridad: 'P2', instrucciones: '', links: [], entregable: '', recurrencia: null, entrega: null, solicitud_id: null, posicion: 0, eliminada_at: null },
        subs: [], horarios: [],
        sched: { tipo: 'normal', personas: personaPorDefecto ? [personaPorDefecto] : [], d1: esHabil(hoy) ? hoy : '', d2: '', hora: 8, horas: 2, horaFin: 18, dias: [] },
      };
    }
    const subs = tareas.filter((t) => t.padre_id === tarea.id).sort((a, b) => a.posicion - b.posicion).map((t) => ({ ...t }));
    const fam = new Set([tarea.id, ...subs.map((s) => s.id)]);
    const rec = tarea.recurrencia;
    return {
      tarea: { ...tarea, links: tarea.links || [] }, subs,
      horarios: horarios.filter((h) => fam.has(h.tarea_id)).map((h) => ({ ...h })),
      sched: rec ? { tipo: 'rec', personas: rec.personas || [], d1: rec.desde || '', d2: '', hora: rec.hora, horas: rec.horas, dias: rec.dias || [] }
        : { tipo: 'normal', personas: [], d1: '', d2: '', hora: 8, horas: 2, horaFin: 18, dias: [] },
    };
  });
  const [subNuevo, setSubNuevo] = useState('');
  const [subPersona, setSubPersona] = useState({}); // persona elegida para agendar cada subtarea
  const [marcadas, setMarcadas] = useState([]); // subtareas elegidas para pasar a Pendientes como tareas propias
  const [linkNuevo, setLinkNuevo] = useState('');
  const [error, setError] = useState('');

  const t = d.tarea;
  const sc = d.sched;
  const setT = (o) => { setError(''); setD((x) => ({ ...x, tarea: { ...x.tarea, ...o } })); };
  const setS = (o) => { setError(''); setD((x) => ({ ...x, sched: { ...x.sched, ...o } })); };
  const per = useMemo(() => Object.fromEntries(personas.map((p) => [p.id, p])), [personas]);
  const familia = useMemo(() => new Set([t.id, ...d.subs.map((s) => s.id)]), [t.id, d.subs]);
  const titulos = useMemo(() => Object.fromEntries([[t.id, t.titulo || 'Esta tarea'], ...d.subs.map((s) => [s.id, s.titulo])]), [t, d.subs]);

  const ocupadosDe = (personaId, ignorarId) => [
    ...horarios.filter((h) => !familia.has(h.tarea_id) && h.persona_id === personaId),
    ...d.horarios.filter((h) => h.persona_id === personaId && h.id !== ignorarId),
    ...eventos.filter((e) => e.persona_id === personaId),
  ];
  const aviso = (h) => {
    const p = per[h.persona_id];
    if (!p) return '';
    if (festivo(h.fecha)) return `Ese día es festivo: ${festivo(h.fecha)}.`;
    if (!esHabil(h.fecha)) return 'Ese día no es hábil.';
    if (h.hora + h.horas > 18) return 'Pasa de las 6:00 PM.';
    const occ = ocupadosDe(h.persona_id, h.id).filter((o) => o.fecha === h.fecha);
    for (let x = h.hora; x < h.hora + h.horas; x++) {
      if (x === p.almuerzo) return `Cruza el almuerzo de ${p.nombre}.`;
      if (occ.some((o) => x >= o.hora && x < o.hora + o.horas)) return `Se cruza con otra cosa de ${p.nombre} a las ${hora12(x)}.`;
    }
    return '';
  };

  // Convierte lo elegido en "Tipo" en horarios (o en una repetición semanal).
  const generar = (s) => {
    if (!s.personas.length) return { error: 'Elige al menos una persona en «Asignar a».' };
    const horas = Number(s.horas);
    if (s.tipo !== 'rango' && horas > 0 && Number(s.hora) + horas > 18) return { error: 'Pasa de las 6:00 PM. Ajusta la hora o la duración.' };
    if (s.tipo === 'rec') {
      if (!s.dias.length) return { error: 'Elige los días en que se repite.' };
      return { recurrencia: { dias: [...s.dias].sort(), hora: Number(s.hora), horas, personas: [...s.personas], desde: s.d1 || ahoraBogota().fecha }, nuevos: [] };
    }
    if (!s.d1) return { error: 'Elige la fecha.' };
    let fechas;
    if (s.tipo === 'rango') {
      if (!s.d2 || s.d2 < s.d1) return { error: 'La fecha fin debe ser igual o posterior a la de inicio.' };
      const ini = Number(s.hora), fin = Number(s.horaFin ?? 18);
      if (s.d2 === s.d1 && fin <= ini) return { error: 'La hora final debe ser después de la hora de inicio.' };
      fechas = diasHabiles(s.d1, s.d2);
      if (!fechas.length) return { error: 'En ese rango no hay días hábiles.' };
      // Rango continuo: el primer día desde la hora de inicio, los del medio completos y el último hasta la hora final.
      const nuevosR = [];
      s.personas.forEach((pid) => fechas.forEach((fecha) => {
        const a = fecha === s.d1 ? ini : 8, b = fecha === s.d2 ? fin : 18;
        ventana(a, b, per[pid]?.almuerzo ?? 13).forEach(([hora, n]) => nuevosR.push({ id: uid(), tarea_id: s.origenTarea || t.id, persona_id: pid, fecha, hora, horas: n }));
      }));
      if (!nuevosR.length) return { error: 'Con esas horas no queda tiempo para agendar. Revisa la hora de inicio y la final.' };
      return { nuevos: nuevosR, recurrencia: null };
    } else {
      if (festivo(s.d1)) return { error: `El ${diaCorto(s.d1)} es festivo (${festivo(s.d1)}).` };
      if (!esHabil(s.d1)) return { error: 'Elige un día entre lunes y viernes.' };
      fechas = [s.d1];
    }
    const nuevos = [];
    s.personas.forEach((pid) => fechas.forEach((fecha) => tramos(Number(s.hora), horas, per[pid]?.almuerzo ?? 13)
      .forEach(([hora, n]) => nuevos.push({ id: uid(), tarea_id: t.id, persona_id: pid, fecha, hora, horas: n }))));
    return { nuevos, recurrencia: null };
  };

  // Al pasar a Rango en una tarea que ya está en la agenda, el inicio se toma del bloque donde se soltó:
  // solo falta elegir la fecha y la hora final. Ese bloque se reemplaza por el rango completo.
  const elegirTipo = (id) => {
    if (id === 'rango' && !esNueva && !sc.d1 && d.horarios.length) {
      const h0 = [...d.horarios].sort((a, b) => (a.fecha + String(a.hora).padStart(2, '0')).localeCompare(b.fecha + String(b.hora).padStart(2, '0')))[0];
      setS({ tipo: id, aplicado: false, d1: h0.fecha, hora: h0.hora, d2: h0.fecha, horaFin: Math.min(18, h0.hora + h0.horas), personas: [h0.persona_id], origenRango: h0.id, origenTarea: h0.tarea_id });
      return;
    }
    setS({ tipo: id, aplicado: false, ...(id !== 'rango' ? { origenRango: null, origenTarea: null } : {}) });
  };
  const sinOrigen = (hs, s2) => (s2.tipo === 'rango' && s2.origenRango ? hs.filter((h) => h.id !== s2.origenRango) : hs);

  const aplicar = () => {
    const g = generar(sc);
    if (g.error) { setError(g.error); return; }
    setD((x) => ({
      ...x,
      tarea: { ...x.tarea, estado: x.tarea.estado === 'pendiente' ? 'asignada' : x.tarea.estado, recurrencia: g.recurrencia ?? x.tarea.recurrencia },
      horarios: [...sinOrigen(x.horarios, x.sched), ...g.nuevos],
      sched: { ...x.sched, aplicado: true, origenRango: null },
    }));
  };

  const guardar = (e, separar = []) => {
    e?.preventDefault?.();
    if (!t.titulo.trim()) { setError('Escribe el nombre de la tarea.'); return; }
    let tarea2 = { ...t, titulo: t.titulo.trim() };
    let hs = d.horarios;
    // En una tarea que ya existe, si se eligió persona y día pero no se oprimió «Agregar este horario», se agrega al guardar.
    const generarAhora = esNueva ? sc.personas.length > 0 : (sc.tipo === 'rec' || (sc.tipo === 'rango' && !sc.aplicado && sc.d2) || (sc.tipo === 'normal' && !sc.aplicado && sc.d1 && sc.personas.length > 0));
    if (generarAhora) {
      const g = generar(sc);
      if (g.error) { setError(g.error); return; }
      if (g.recurrencia) tarea2.recurrencia = g.recurrencia;
      hs = [...sinOrigen(hs, sc), ...g.nuevos];
    }
    if (tarea2.estado === 'pendiente' && (hs.some((h) => h.tarea_id === tarea2.id) || tarea2.recurrencia)) tarea2.estado = 'asignada';
    const aparte = new Set(separar);
    const todas = d.subs.map((s, i) => ({ ...s, titulo: s.titulo.trim() || `Parte ${i + 1}`, agenda_id: tarea2.agenda_id, cliente_id: tarea2.cliente_id }));
    const subs = todas.filter((s) => !aparte.has(s.id)).map((s, i) => ({ ...s, posicion: i }));
    // Cada subtarea elegida pasa a ser una tarea propia (con el nombre de la tarea principal para no perder el contexto).
    // Si ya tenía horarios, los conserva; si no, queda en Pendiente.
    const separadas = todas.filter((s) => aparte.has(s.id)).map((s) => ({
      ...s, padre_id: null, origen_id: tarea2.id, posicion: 0, solicitud_id: tarea2.solicitud_id || null, // así, al asignarla, al encargado le llega el correo de la solicitud
      pedido_por: tarea2.pedido_por || null, pedido_email: tarea2.pedido_email || null, pedido_asunto: tarea2.pedido_asunto || null,
      titulo: `${s.titulo} · ${tarea2.titulo}`,
      estado: hs.some((h) => h.tarea_id === s.id) ? (s.estado === 'pendiente' ? 'asignada' : s.estado) : 'pendiente',
      prioridad: s.prioridad || tarea2.prioridad,
      instrucciones: s.instrucciones || tarea2.instrucciones || '',
      links: s.links?.length ? s.links : (tarea2.links || []),
      entrega: s.entrega || tarea2.entrega || null,
    }));
    onGuardar({ tarea: tarea2, subs, separadas, horarios: hs, idsAnteriores: esNueva ? [] : [tarea.id, ...tareas.filter((x) => x.padre_id === tarea.id).map((x) => x.id)] });
  };

  // Persona sugerida para una subtarea: la que ya la tiene agendada, la última elegida en «Asignar a» o la de la tarea completa.
  const personaSub = (sub) => subPersona[sub.id]
    || d.horarios.find((h) => h.tarea_id === sub.id)?.persona_id
    || sc.personas[sc.personas.length - 1]
    || d.horarios.find((h) => h.tarea_id === t.id)?.persona_id
    || '';
  const agendarSub = (sub) => {
    const pid = personaSub(sub);
    if (!pid) { setError(`Elige a quién le toca «${sub.titulo}» antes de agendarla.`); return; }
    const hueco = primerHueco({ ocupados: ocupadosDe(pid), almuerzo: per[pid].almuerzo, horas: 2 });
    if (!hueco) { setError(`${per[pid].nombre} no tiene huecos libres en los próximos 30 días.`); return; }
    setD((x) => ({
      ...x,
      subs: x.subs.map((s) => (s.id === sub.id && s.estado === 'pendiente' ? { ...s, estado: 'asignada' } : s)),
      tarea: { ...x.tarea, estado: x.tarea.estado === 'pendiente' ? 'asignada' : x.tarea.estado },
      horarios: [...x.horarios, { id: uid(), tarea_id: sub.id, persona_id: pid, fecha: hueco.fecha, hora: hueco.hora, horas: hueco.horas }],
    }));
  };

  const setH = (id, o) => setD((x) => ({ ...x, horarios: x.horarios.map((h) => (h.id === id ? { ...h, ...o } : h)) }));
  const horariosOrden = [...d.horarios].sort((a, b) => (a.fecha + String(a.hora).padStart(2, '0')).localeCompare(b.fecha + String(b.hora).padStart(2, '0')));
  const nDias = sc.tipo === 'rango' ? diasHabiles(sc.d1, sc.d2).length : 0;
  const durTxt = Number(sc.horas) === 0 ? 'jornada completa (8 a 6, menos el almuerzo de cada persona)' : `${sc.horas} h desde las ${hora12(Number(sc.hora))}`;
  const pista = sc.tipo === 'rango'
    ? (nDias && sc.d1 && sc.d2 ? `Desde el ${diaCorto(sc.d1)} a las ${hora12(Number(sc.hora))} hasta el ${diaCorto(sc.d2)} a las ${hora12(Number(sc.horaFin ?? 18))}: ${nDias} ${nDias === 1 ? 'día hábil' : 'días hábiles'}, sin fines de semana, festivos ni almuerzo. Los días del medio van completos.` : 'Elige fecha y hora de inicio, y fecha y hora final. Se saltan fines de semana, festivos y el almuerzo.')
    : sc.tipo === 'rec' ? `Se repite cada semana los días elegidos: ${durTxt}.${esNueva ? '' : ' Se aplica al guardar.'}`
      : `Un solo día: ${durTxt}. Para tareas de varios días usa Rango.`;
  const color = colorDe(t.padre_id || t.id);

  return (
    <div className="modal-fondo">
      <form className="modal" role="dialog" aria-modal="true" aria-label={esNueva ? 'Nueva tarea' : 'Editar tarea'} onSubmit={guardar}>
        <div className="modal-head">
          <span className="sw-lg" style={{ background: color }} />
          <h2 className="grow">{esNueva ? 'Nueva tarea' : 'Editar tarea'}</h2>
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onCancelar}>×</button>
        </div>

        <label className="field">Nombre<input value={t.titulo} onChange={(e) => setT({ titulo: e.target.value })} placeholder="Nombre de la tarea…" autoFocus={esNueva} /></label>

        <div className="grid2">
          <label className="field">Cliente
            <select value={t.cliente_id || ''} onChange={(e) => setT({ cliente_id: e.target.value || null })}>
              <option value="">— Sin cliente —</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            <small className="nota-color"><span className="sw" style={{ background: color }} /> Color propio de la tarea (sus subtareas usan el mismo)</small>
          </label>
          <label className="field">Agenda
            <select value={t.agenda_id} onChange={(e) => setT({ agenda_id: e.target.value })}>
              {agendas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </label>
        </div>

        {esAdmin && !t.padre_id && <CamposFee t={t} setT={setT} />}

        <div className="field"><span>Prioridad</span>
          <div className="opts3">
            {['P1', 'P2', 'P3'].map((p) => (
              <button type="button" key={p} aria-pressed={t.prioridad === p} className={'opt ' + p.toLowerCase() + (t.prioridad === p ? ' on' : '')} onClick={() => setT({ prioridad: p })}>
                <b>{p}</b><small>{PRIO[p].hint}</small>
              </button>
            ))}
          </div>
        </div>

        <section className="caja">
          <div className="field"><span>Tipo</span>
            <div className="opts3">
              {TIPOS.map(([id, label, hint]) => (
                <button type="button" key={id} aria-pressed={sc.tipo === id} className={'opt' + (sc.tipo === id ? ' on naranja' : '')} onClick={() => elegirTipo(id)}>
                  <b>{id === 'normal' && !esNueva ? 'Un horario' : label}</b><small>{hint}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="field"><span>Asignar a</span>
            <div className="chips-personas">
              {personas.map((p) => {
                const on = sc.personas.includes(p.id);
                return (
                  <button type="button" key={p.id} aria-pressed={on} className={'chip-persona' + (on ? ' on' : '')}
                    onClick={() => setS({ personas: on ? sc.personas.filter((x) => x !== p.id) : [...sc.personas, p.id], aplicado: false })}>
                    <span style={{ background: p.color }}>{p.nombre[0]}</span>{p.nombre}<small>({agendas.find((a) => a.id === p.agenda_id)?.nombre})</small>
                  </button>
                );
              })}
            </div>
          </div>
          {sc.tipo === 'rec' && (
            <div className="field azul"><span>Se repite los días</span>
              <div className="row-inline wrap">
                {DIAS.map((lbl, i) => {
                  const on = sc.dias.includes(i);
                  return <button type="button" key={lbl} aria-pressed={on} className={'dia' + (on ? ' on' : '')} onClick={() => setS({ dias: on ? sc.dias.filter((x) => x !== i) : [...sc.dias, i] })}>{lbl}</button>;
                })}
              </div>
            </div>
          )}
          <div className="grid4">
            <label className="field">{sc.tipo === 'rec' ? 'Desde' : sc.tipo === 'rango' ? 'Fecha inicio' : 'Día'}<input type="date" value={sc.d1} onChange={(e) => setS({ d1: e.target.value, aplicado: false })} /></label>
            {sc.tipo === 'rango' && (
              <label className="field">Hora de inicio
                <select value={sc.hora} onChange={(e) => setS({ hora: Number(e.target.value), aplicado: false })}>
                  {Array.from({ length: 10 }, (_, i) => 8 + i).map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
                </select>
              </label>
            )}
            {sc.tipo === 'rango' && <label className="field">Fecha fin<input type="date" value={sc.d2} onChange={(e) => setS({ d2: e.target.value, aplicado: false })} /></label>}
            {sc.tipo === 'rango' && (
              <label className="field">Hora final
                <select value={sc.horaFin ?? 18} onChange={(e) => setS({ horaFin: Number(e.target.value), aplicado: false })}>
                  {Array.from({ length: 10 }, (_, i) => 9 + i).map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
                </select>
              </label>
            )}
            {sc.tipo !== 'rango' && <label className="field">Duración
              <select value={sc.horas} onChange={(e) => setS({ horas: Number(e.target.value), aplicado: false })}>
                <option value={0}>Día completo</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} h</option>)}
              </select>
            </label>}
            {sc.tipo !== 'rango' && Number(sc.horas) > 0 && (
              <label className="field">Hora de inicio
                <select value={sc.hora} onChange={(e) => setS({ hora: Number(e.target.value), aplicado: false })}>
                  {Array.from({ length: 10 }, (_, i) => 8 + i).map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
                </select>
              </label>
            )}
          </div>
          <small className="muted">{pista}</small>
          {!esNueva && sc.personas.length === 1 && d.horarios.some((h) => h.persona_id !== sc.personas[0]) && (
            <button type="button" className="btn-azul" onClick={() => { setError(''); setD((x) => ({ ...x, horarios: x.horarios.map((h) => ({ ...h, persona_id: sc.personas[0] })) })); }}>
              Pasar todos los horarios a {per[sc.personas[0]]?.nombre}
            </button>
          )}
          {!esNueva && sc.tipo !== 'rec' && (
            <button type="button" className="btn-azul" onClick={aplicar}>{sc.tipo === 'rango' ? (sc.origenRango ? 'Extender el horario hasta la fecha final' : 'Agregar estos días a los horarios') : 'Agregar este horario'}</button>
          )}

          {!esNueva && (
            <div className="horarios">
              <span className="field-label">Horarios en el cronograma · {d.horarios.length}</span>
              {t.recurrencia && (
                <div className="rec-box">
                  <span className="grow"><b>Se repite:</b> {t.recurrencia.dias.map((i) => DIAS[i]).join(', ')} · {t.recurrencia.horas ? `${hora12(t.recurrencia.hora)}, ${t.recurrencia.horas} h` : 'jornada completa'} · {t.recurrencia.personas.map((x) => per[x]?.nombre).join(', ')}</span>
                  <button type="button" className="btn-mini" onClick={() => setT({ recurrencia: null })}>Quitar repetición</button>
                </div>
              )}
              {!d.horarios.length && !t.recurrencia && <small className="muted">Todavía no está en la agenda de nadie.</small>}
              {horariosOrden.map((h) => {
                const w = aviso(h);
                return (
                  <div key={h.id} className="horario-fila">
                    {d.subs.length > 0 && (
                      <select aria-label="Parte de la tarea" value={h.tarea_id} onChange={(e) => setH(h.id, { tarea_id: e.target.value })}>
                        <option value={t.id}>Tarea completa</option>
                        {d.subs.map((s) => <option key={s.id} value={s.id}>{s.titulo}</option>)}
                      </select>
                    )}
                    <select aria-label="Persona" value={h.persona_id} onChange={(e) => setH(h.id, { persona_id: e.target.value })}>
                      {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                    </select>
                    <input type="date" aria-label="Día" value={h.fecha} onChange={(e) => e.target.value && setH(h.id, { fecha: e.target.value })} />
                    <select aria-label="Hora" value={h.hora} onChange={(e) => setH(h.id, { hora: Number(e.target.value) })}>
                      {Array.from({ length: 10 }, (_, i) => 8 + i).map((x) => <option key={x} value={x}>{hora12(x)}</option>)}
                    </select>
                    <select aria-label="Duración" value={h.horas} onChange={(e) => setH(h.id, { horas: Number(e.target.value) })}>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} h</option>)}
                    </select>
                    <button type="button" className="btn-x" aria-label="Quitar horario" onClick={() => setD((x) => ({ ...x, horarios: x.horarios.filter((y) => y.id !== h.id) }))}>×</button>
                    {w && <small className="aviso">{w}</small>}
                    {!w && h.tarea_id !== t.id && <small className="muted">{titulos[h.tarea_id]}</small>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="field"><span>Estado</span>
          <div className="opts4">
            {ESTADOS.map((e) => (
              <button type="button" key={e.id} aria-pressed={t.estado === e.id} className="opt" onClick={() => setT({ estado: e.id })}
                style={t.estado === e.id ? { background: e.bg, color: e.fg, borderColor: e.dot } : undefined}>
                <b><span className="estado-dot" style={{ background: e.dot }} /> {e.label}</b>
              </button>
            ))}
          </div>
        </div>

        <div className="field"><span>Subtareas <em>· para campañas o pautas con varias piezas</em></span>
          {d.subs.map((s) => {
            const agendada = d.horarios.some((h) => h.tarea_id === s.id);
            return (
              <div key={s.id} className={'sub-fila' + (esNueva ? ' nueva' : '')}>
                <input type="checkbox" className="check-sub" aria-label={`Pasar «${s.titulo}» a Pendientes`} title="Marcar para pasarla a Pendientes como tarea propia"
                  checked={marcadas.includes(s.id)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, s.id] : m.filter((x) => x !== s.id)))} />
                <input className="grow" aria-label="Nombre de la subtarea" value={s.titulo} onChange={(e) => setD((x) => ({ ...x, subs: x.subs.map((y) => (y.id === s.id ? { ...y, titulo: e.target.value } : y)) }))} />
                <select aria-label="Estado de la subtarea" value={s.estado} onChange={(e) => setD((x) => ({ ...x, subs: x.subs.map((y) => (y.id === s.id ? { ...y, estado: e.target.value } : y)) }))}>
                  {ESTADOS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                </select>
                {!esNueva && (
                  <select aria-label="Persona de la subtarea" value={personaSub(s)} onChange={(e) => { setError(''); setSubPersona((m) => ({ ...m, [s.id]: e.target.value })); }}>
                    <option value="">¿Para quién?</option>
                    {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                )}
                {!esNueva && <button type="button" className="btn-azul sm" onClick={() => agendarSub(s)}>{agendada ? 'Otro horario' : 'Agendar'}</button>}
                <button type="button" className="btn-x" aria-label="Quitar subtarea" onClick={() => { setMarcadas((m) => m.filter((x) => x !== s.id)); setD((x) => ({ ...x, subs: x.subs.filter((y) => y.id !== s.id), horarios: x.horarios.filter((h) => h.tarea_id !== s.id) })); }}>×</button>
              </div>
            );
          })}
          {d.subs.length > 0 && (
            <div className="separar-subs">
              <button type="button" className="btn-mini" onClick={() => setMarcadas(marcadas.length === d.subs.length ? [] : d.subs.map((s) => s.id))}>
                {marcadas.length === d.subs.length ? 'Quitar selección' : 'Marcar todas'}
              </button>
              <button type="button" className="btn-azul sm" disabled={!marcadas.length} onClick={() => guardar(null, marcadas)}>
                {marcadas.length ? `Pasar ${marcadas.length === 1 ? '1 subtarea' : `${marcadas.length} subtareas`} a Pendientes` : 'Marca las subtareas para pasarlas a Pendientes'}
              </button>
              <small className="muted">Cada una queda como una tarjeta propia, para que ninguna se pase por alto.</small>
            </div>
          )}
          <div className="row-inline">
            <input className="grow" aria-label="Nueva subtarea" placeholder="Ej. Post 1, Video 2…" value={subNuevo} onChange={(e) => setSubNuevo(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btn-sub')?.click(); } }} />
            <button id="btn-sub" type="button" className="btn-dashed" onClick={() => {
              if (!subNuevo.trim()) return;
              setD((x) => ({ ...x, subs: [...x.subs, { id: uid(), padre_id: t.id, agenda_id: t.agenda_id, cliente_id: t.cliente_id, titulo: subNuevo.trim(), estado: 'pendiente', prioridad: t.prioridad, instrucciones: '', links: [], entregable: '', recurrencia: null, entrega: null, solicitud_id: null, posicion: x.subs.length, eliminada_at: null }] }));
              setSubNuevo('');
            }}>+ Agregar subtarea</button>
          </div>
        </div>

        <label className="field">Instrucciones<textarea rows={3} value={t.instrucciones || ''} onChange={(e) => setT({ instrucciones: e.target.value })} placeholder="Instrucciones para el equipo…" /></label>

        <div className="field"><span>Links de referencia</span>
          {(t.links || []).map((u, i) => (
            <div key={i} className="row-inline"><a className="grow link-corto" href={u} target="_blank" rel="noreferrer">{u}</a>
              <button type="button" className="btn-x" aria-label="Quitar link" onClick={() => setT({ links: t.links.filter((_, j) => j !== i) })}>×</button></div>
          ))}
          <div className="row-inline">
            <input className="grow" type="url" aria-label="Nuevo link" placeholder="https://…" value={linkNuevo} onChange={(e) => setLinkNuevo(e.target.value)} />
            <button type="button" className="btn-dashed" onClick={() => { if (linkNuevo.trim()) { setT({ links: [...(t.links || []), linkNuevo.trim()] }); setLinkNuevo(''); } }}>+ Agregar link</button>
          </div>
        </div>

        <label className="field">Link entregable<input type="url" value={t.entregable || ''} onChange={(e) => setT({ entregable: e.target.value })} placeholder="https://…" /></label>

        <div className="field"><span>Pedido por</span>
          <div className="grid2">
            <input aria-label="Nombre de quien pidió la tarea" value={t.pedido_por || ''} onChange={(e) => setT({ pedido_por: e.target.value })} placeholder="Nombre" />
            <input type="email" aria-label="Correo de quien pidió la tarea" value={t.pedido_email || ''} onChange={(e) => setT({ pedido_email: e.target.value.trim() })} placeholder="correo@cliente.com" />
          </div>
          {(() => {
            const link = (t.entregable || '').match(/https?:\/\/\S+/)?.[0];
            const listo = link && t.pedido_email;
            const nombre = (t.pedido_por || '').trim().split(/\s+/)[0];
            const abrir = () => {
              const asunto = t.pedido_asunto ? `Re: ${t.pedido_asunto}` : `Entrega: ${t.titulo}`;
              const cuerpo = `Hola${nombre ? ` ${nombre}` : ''}, ¿cómo estás?\n\nTe compartimos ${t.titulo}:\n${link}\n\nQuedamos atentos a tus comentarios.\n\nUn abrazo,\nOLOVER Studio`;
              const url = `https://mail.google.com/mail/?view=cm&fs=1&authuser=${encodeURIComponent(perfil?.email || '')}&to=${encodeURIComponent(t.pedido_email)}&cc=${encodeURIComponent('solicitudes@oloverstudio.com')}&su=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
              window.open(url, '_blank', 'noopener');
            };
            return (
              <div className="responder">
                <button type="button" className="btn-azul sm" disabled={!listo} onClick={abrir}>
                  {nombre ? `Responder a ${nombre} con el link` : 'Responder con el link'}
                </button>
                <small className="muted">{!t.pedido_email ? 'Falta el correo de quien lo pidió.' : !link ? 'Pega el link del proyecto en «Link entregable» para poder responder.' : 'Se abre un correo listo en Gmail para que lo revises y lo envíes.'}</small>
              </div>
            );
          })()}
        </div>

        {error && <div className="alert" role="alert">{error}</div>}

        <div className="actions">
          {!esNueva && <button type="button" className="btn btn-peligro" onClick={() => onPapelera(t.id)}>Enviar a papelera</button>}
          <span className="grow" />
          <button type="button" className="btn btn-light" onClick={onCancelar}>Cancelar</button>
          <button type="submit" className="btn btn-dark">Guardar tarea</button>
        </div>
      </form>
    </div>
  );
}

// Solo administración: ¿esta pieza es de un fee? Cuántos créditos consume (se reservan ya y se descuentan al terminarla).
function CamposFee({ t, setT }) {
  const [fees, setFees] = useState(null);
  useEffect(() => {
    supabase.from('paquetes').select('id, nombre, cliente_id, creditos, estado, clientes(nombre), paquete_items(concepto, creditos_unidad, posicion)').eq('estado', 'activo')
      .then(({ data }) => setFees(data || []));
  }, []);
  if (!fees) return null;
  const actual = fees.find((f) => f.id === t.fee_paquete_id);
  const delCliente = fees.filter((f) => f.cliente_id && f.cliente_id === t.cliente_id);
  const opciones = t.cliente_id ? (delCliente.length ? delCliente : []) : fees;
  if (!opciones.length && !actual) return null;
  const lista = actual && !opciones.includes(actual) ? [actual, ...opciones] : opciones;
  const items = (actual?.paquete_items || []).sort((a, b) => a.posicion - b.posicion);
  const calc = (servicio, cantidad) => {
    const it = items.find((x) => x.concepto === servicio);
    return it && Number(cantidad) > 0 ? Math.round(Number(cantidad) * Number(it.creditos_unidad) * 10) / 10 : null;
  };
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  return (
    <div className="fee-modal">
      <span className="fee-modal-tit">Fee del cliente <small className="muted" style={{ fontWeight: 500 }}>· los créditos se reservan ahora y se descuentan cuando la tarea pase a Terminada</small></span>
      <label className="field">¿De qué fee es?
        <select value={t.fee_paquete_id || ''} onChange={(e) => setT({ fee_paquete_id: e.target.value || null, ...(e.target.value ? {} : { fee_servicio: null, fee_cantidad: null, fee_creditos: null }) })}>
          <option value="">— No es de un fee —</option>
          {lista.map((f) => <option key={f.id} value={f.id}>{t.cliente_id ? '' : (f.clientes?.nombre || '') + ' · '}{f.nombre}</option>)}
        </select>
      </label>
      {actual && (
        <>
          <label className="field">Servicio
            <select value={t.fee_servicio || ''} onChange={(e) => setT({ fee_servicio: e.target.value || null, fee_creditos: calc(e.target.value, t.fee_cantidad) ?? t.fee_creditos })}>
              <option value="">— Otro —</option>
              {items.map((it) => <option key={it.concepto} value={it.concepto}>{it.concepto} ({Number(it.creditos_unidad)} cr.)</option>)}
            </select>
          </label>
          <label className="field">Cantidad<input type="number" min="0" step="any" value={t.fee_cantidad ?? ''} placeholder="Ej.: 3 minutos" onChange={(e) => setT({ fee_cantidad: num(e.target.value), fee_creditos: calc(t.fee_servicio, e.target.value) ?? t.fee_creditos })} /></label>
          <label className="field">Créditos que consume<input type="number" min="0" step="any" value={t.fee_creditos ?? ''} onChange={(e) => setT({ fee_creditos: num(e.target.value) })} /></label>
        </>
      )}
    </div>
  );
}
