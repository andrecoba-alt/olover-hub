import { PRIO } from './util.js';

// Panel izquierdo: estados desplegables, tareas por cliente, subtareas, papelera y tarea rápida.
export default function Panel(p) {
  return (
    <aside className="crono-panel" aria-label="Tareas">
      {!p.verPapelera && (
        <>
          <div className="panel-filtros">
            <input type="search" aria-label="Buscar tarea" placeholder="Buscar tarea…" value={p.busqueda} onChange={(e) => p.setBusqueda(e.target.value)} />
            <select aria-label="Filtrar por cliente" value={p.clienteFiltro} onChange={(e) => p.setClienteFiltro(e.target.value)}>
              <option value="">Todos los clientes</option>
              {p.clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>

          {p.secciones.map((s) => (
            <section key={s.id} className="estado">
              <button type="button" className="estado-head" aria-expanded={s.abierto} onClick={() => p.toggle(s.id)} style={{ background: s.bg, color: s.fg }}>
                <span className="estado-dot" style={{ background: s.dot }} />
                <span className="grow">{s.label}</span>
                <b>{s.total}</b>
                <span className="chev" style={{ transform: s.abierto ? 'rotate(180deg)' : 'none' }}>▾</span>
              </button>
              {s.abierto && (
                <div className="estado-body">
                  {!s.total && <small className="muted">{s.id === 'terminada' ? 'Nada terminado esta semana.' : 'Nada por aquí.'}</small>}
                  {s.grupos.map((g) => (
                    <div key={g.cliente} className="grupo">
                      <div className="grupo-head"><span className="sw" style={{ background: g.color }} /><span className="grow">{g.cliente}</span><small>{g.items.length}</small></div>
                      {g.items.map((t) => (
                        <div key={t.id} className="tarea-wrap">
                          <div className="row-inline">
                            <button type="button" className={'tarea' + (t.seleccionada ? ' on' : '')} style={{ borderLeftColor: t.color }}
                              aria-label={`${t.prioridad} ${t.titulo}. Clic para editar, arrastra para agendar.`}
                              onClick={p.drag.click(t.id)} onPointerDown={p.drag.down({ modo: 'nuevo', tareaId: t.id, horas: 2 })}
                              onPointerMove={p.drag.move} onPointerUp={p.drag.up} onPointerCancel={p.drag.up}>
                              <span className="prio" style={{ background: PRIO[t.prioridad].bg, color: PRIO[t.prioridad].fg }}>{t.prioridad}</span>
                              <span className="grow tarea-txt">
                                <span>{t.titulo}</span>
                                {t.subs.length > 0 && <small>{t.subs.length} subtareas · {t.subsTerminadas} terminadas</small>}
                              </span>
                              {t.arrastre && <span className="arrastre" title="Viene de una semana anterior">↻</span>}
                              <span className="caritas">{t.personas.map((x) => <span key={x.id} style={{ background: x.color }}>{x.nombre[0]}</span>)}</span>
                            </button>
                            {t.subs.length > 0 && (
                              <button type="button" className="sub-toggle" aria-expanded={t.subsAbiertas} aria-label="Ver subtareas" onClick={() => p.toggleSubs(t.id)}>
                                <span style={{ transform: t.subsAbiertas ? 'rotate(180deg)' : 'none' }}>▾</span>
                              </button>
                            )}
                          </div>
                          {t.subsAbiertas && (
                            <div className="subs">
                              {t.subs.map((u) => (
                                <button type="button" key={u.id} className="sub" aria-label={`${u.titulo} de ${t.titulo}. Arrastra para agendar.`}
                                  onClick={p.drag.click(t.id)} onPointerDown={p.drag.down({ modo: 'nuevo', tareaId: u.id, horas: 2 })}
                                  onPointerMove={p.drag.move} onPointerUp={p.drag.up} onPointerCancel={p.drag.up}>
                                  <span className="estado-dot" style={{ background: u.dot }} />
                                  <span className="grow">{u.titulo}</span>
                                  <small>{u.estadoLabel}{u.agendada ? ' · agendada' : ''}</small>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
          <p className="muted ayuda">Arrastra una tarea o subtarea hasta la agenda para programarla. Las pendientes se quedan aquí, semana tras semana, hasta que las muevas.</p>
        </>
      )}

      {p.verPapelera && (
        <section className="papelera" aria-label="Papelera">
          <h3>Papelera</h3>
          <small className="muted">Las tareas se eliminan solas después de 30 días.</small>
          {!p.papelera.length && <small className="muted">La papelera está vacía.</small>}
          {p.papelera.map((x) => (
            <div key={x.id} className="papelera-item" style={{ borderLeftColor: x.color }}>
              <div className="row-inline"><b className="grow">{x.titulo}</b><span className="dias">{x.dias} días</span></div>
              <small className="muted">{x.cliente}</small>
              <div className="row-inline">
                <button type="button" className="btn-lima" onClick={() => p.restaurar(x.id)}>Restaurar</button>
                <button type="button" className="btn-x" aria-label="Eliminar definitivamente" onClick={() => p.purgar(x.id)}>×</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <button type="button" className="btn btn-light" onClick={p.togglePapelera}>
        {p.verPapelera ? 'Ver tareas' : 'Papelera'}{!p.verPapelera && p.papelera.length > 0 && <span className="badge-lima">{p.papelera.length}</span>}
      </button>
      <form className="row-inline" onSubmit={(e) => { e.preventDefault(); p.agregarRapida(); }}>
        <input aria-label="Tarea rápida" placeholder="Tarea rápida…" value={p.rapida} onChange={(e) => p.setRapida(e.target.value)} className="input" />
        <button type="submit" className="btn-mas" aria-label="Agregar a Pendiente">+</button>
      </form>
    </aside>
  );
}
