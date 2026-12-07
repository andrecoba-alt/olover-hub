import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { diaCorto, hora12 } from '../lib/fechas.js';

// Vista provisional para las pruebas: muestra lo que entra desde Solicitudes.
// Se reemplaza por el cronograma por horas cuando esté listo.
const ESTADO = { pendiente: 'Pendiente', asignada: 'Asignada', revision: 'Revisión', terminada: 'Terminada' };

export default function TareasProvisional() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => Promise.all([
      supabase.from('tareas').select('id, padre_id, agenda_id, titulo, estado, prioridad, entrega, posicion, created_at, clientes(nombre), solicitud_id')
        .is('eliminada_at', null).order('created_at', { ascending: false }).limit(300),
      supabase.from('horarios').select('id, tarea_id, fecha, hora, horas, personas(nombre, color)').order('fecha'),
      supabase.from('agendas').select('id, nombre').order('posicion'),
    ]).then(([t, h, a]) => {
      if (!vivo) return;
      const e = t.error || h.error || a.error;
      if (e) { setError(e.message); return; }
      setDatos({ tareas: t.data, horarios: h.data, agendas: a.data });
    });
    cargar();
    const canal = supabase.channel('hub-tareas-provisional')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tareas' }, cargar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'horarios' }, cargar)
      .subscribe();
    return () => { vivo = false; supabase.removeChannel(canal); };
  }, []);

  const madres = datos ? datos.tareas.filter((t) => !t.padre_id) : [];

  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">Vista provisional para las pruebas</span>
          <h1>Cronograma</h1>
          <p>Aquí ves las tareas que se crean desde Solicitudes. El cronograma por horas, con arrastrar y alargar, reemplaza esta vista en el siguiente paso.</p>
        </div>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      {!datos && !error && <div className="empty">Cargando…</div>}
      {datos && !madres.length && <div className="empty">Todavía no hay tareas. Envía una solicitud al cronograma y aparece aquí.</div>}
      {datos && datos.agendas.map((a) => {
        const lista = madres.filter((t) => t.agenda_id === a.id);
        if (!lista.length) return null;
        return (
          <section key={a.id} className="block">
            <h3>{a.nombre} <small>· {lista.length}</small></h3>
            <div className="list">
              {lista.map((t) => {
                const subs = datos.tareas.filter((x) => x.padre_id === t.id).sort((x, y) => x.posicion - y.posicion);
                const hs = datos.horarios.filter((h) => h.tarea_id === t.id);
                return (
                  <article key={t.id} className="row">
                    <div className="meta"><b>{t.clientes?.nombre || 'Sin cliente'}</b><span>{ESTADO[t.estado]}</span>{t.entrega && <span>Entrega {diaCorto(t.entrega)}</span>}{t.solicitud_id && <span>· desde correo</span>}</div>
                    <h3><span className={'chip ' + t.prioridad.toLowerCase()} style={{ marginRight: 8 }}>{t.prioridad}</span>{t.titulo}</h3>
                    {subs.length > 0 && <p>Subtareas: {subs.map((x) => x.titulo).join(' · ')}</p>}
                    {hs.length > 0 && (
                      <div className="chips">
                        {hs.map((h) => <span key={h.id} className="chip" style={{ background: h.personas?.color }}>{h.personas?.nombre} · {diaCorto(h.fecha)}, {hora12(h.hora)} · {h.horas} h</span>)}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
