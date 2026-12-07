import { DIAS, carriles } from './util.js';
import { diaCorto, festivo, hora12 } from '../lib/fechas.js';

const HORAS = Array.from({ length: 10 }, (_, i) => 8 + i);
const corta = (h) => `${h > 12 ? h - 12 : h} ${h >= 12 ? 'PM' : 'AM'}`;

// La semana de una persona, por horas. Los bloques llegan ya calculados desde el Cronograma.
export default function Agenda({ persona, dias, hoy, H, bloquesDe, ghost, puedeAlmuerzo, onAlmuerzo, drag }) {
  let total = 0; const vistos = new Set();
  const columnas = dias.map((fecha) => {
    const hol = festivo(fecha);
    const lista = hol ? [] : carriles(bloquesDe(persona.id, fecha).map((b) => ({ ...b })));
    lista.forEach((b) => { if (b.tareaId && !vistos.has(b.tareaId)) { vistos.add(b.tareaId); total++; } });
    return { fecha, hol, lista };
  });
  const lineas = `repeating-linear-gradient(to bottom, #F2F2F5 0, #F2F2F5 1px, transparent 1px, transparent ${H}px)`;

  return (
    <section className="agenda" aria-label={`Agenda de ${persona.nombre}`}>
      <div className="agenda-head">
        <span className="avatar sm" style={{ background: persona.color, color: '#101523' }}>{persona.nombre[0]}</span>
        <b>{persona.nombre}</b>
        <small>{total === 1 ? '1 tarea esta semana' : `${total} tareas esta semana`}</small>
        <span className="grow" />
        {puedeAlmuerzo ? (
          <label className="almuerzo">Almuerzo
            <select value={persona.almuerzo} onChange={(e) => onAlmuerzo(persona, Number(e.target.value))}>
              {[11, 12, 13, 14].map((h) => <option key={h} value={h}>{hora12(h)}</option>)}
            </select>
          </label>
        ) : <small>Almuerzo {hora12(persona.almuerzo)}</small>}
      </div>
      <div className="agenda-scroll">
        <div className="agenda-grid" style={{ gridTemplateColumns: '54px repeat(5, minmax(0, 1fr))' }}>
          <span className="agenda-corner" />
          {columnas.map(({ fecha, hol }, i) => (
            <span key={fecha} className={'agenda-day' + (fecha === hoy ? ' hoy' : '')}>
              <small>{DIAS[i]}</small><b>{Number(fecha.slice(8))}</b>{hol && <em>Festivo</em>}
            </span>
          ))}
          <div className="agenda-hours">
            {HORAS.map((h) => <span key={h} style={{ height: H }}>{corta(h)}</span>)}
          </div>
          {columnas.map(({ fecha, hol, lista }) => {
            const g = ghost && ghost.personaId === persona.id && ghost.fecha === fecha ? ghost : null;
            return (
              <div key={fecha} className={'agenda-col' + (hol ? ' festivo' : '') + (fecha === hoy ? ' hoy' : '')} data-col={`${persona.id}|${fecha}`}
                style={{ height: H * 10, backgroundImage: hol ? undefined : lineas }}>
                {hol && <div className="festivo-txt"><b>Festivo</b><small>{hol}</small></div>}
                {!hol && <div className="almuerzo-franja" aria-hidden="true" style={{ top: (persona.almuerzo - 8) * H, height: H }}>{H >= 40 ? 'Almuerzo' : ''}</div>}
                {lista.map((b) => {
                  const alto = b.horas * H - 3;
                  const estilo = {
                    top: (b.hora - 8) * H + 1, height: alto,
                    left: `calc(${(b.carril * 100) / b.carriles}% + 2px)`, width: `calc(${100 / b.carriles}% - 4px)`,
                    background: b.color, opacity: b.atenuado ? 0.3 : b.terminada ? 0.5 : 1,
                    borderColor: b.seleccionado ? '#101523' : b.revision ? '#101523' : 'transparent',
                  };
                  const contenido = (
                    <>
                      <span className="bloque-top">
                        <span className="bloque-dot" style={{ background: b.dot }} />
                        <span className="bloque-titulo" style={{ whiteSpace: alto < 44 ? 'nowrap' : 'normal' }}>{b.titulo}</span>
                        {b.recurrente && <span className="bloque-icon" title="Se repite">↻</span>}
                      </span>
                      {alto >= 60 && b.sub && b.carriles === 1 && <span className="bloque-sub">{b.sub}</span>}
                    </>
                  );
                  if (b.evento) {
                    return (
                      <a key={b.key} className="bloque evento" style={estilo} href={b.enlace || undefined} target="_blank" rel="noreferrer"
                        title={`${b.titulo} · ${hora12(b.hora)} · Google Calendar`} aria-label={`Reunión: ${b.titulo}, ${diaCorto(fecha)} ${hora12(b.hora)}`}>
                        {contenido}
                      </a>
                    );
                  }
                  return (
                    <button key={b.key} type="button" className={'bloque' + (b.virtual ? ' virtual' : '')} style={estilo}
                      aria-label={`${b.titulo}, ${diaCorto(fecha)} ${hora12(b.hora)}, ${b.horas} h`}
                      onClick={drag.click(b.tareaId)}
                      onPointerDown={b.virtual ? undefined : drag.down({ modo: 'mover', id: b.id, tareaId: b.tareaId, personaId: persona.id, fecha, hora: b.hora, horas: b.horas })}
                      onPointerMove={drag.move} onPointerUp={drag.up} onPointerCancel={drag.up}>
                      {contenido}
                      {!b.virtual && alto >= 22 && (
                        <span className="bloque-resize" aria-hidden="true"
                          onPointerDown={drag.down({ modo: 'alargar', id: b.id, tareaId: b.tareaId, personaId: persona.id, fecha, hora: b.hora, horas: b.horas })} />
                      )}
                    </button>
                  );
                })}
                {g && (
                  <div className="bloque fantasma" aria-hidden="true" style={{ top: (g.hora - 8) * H + 1, height: g.horas * H - 2, background: g.color }}>
                    {g.copia ? 'Copia · ' : ''}{corta(g.hora)} · {g.horas} h
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
